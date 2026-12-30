import { describe, expect, test } from 'vitest'
import { planDistribution, seededRandom, shuffled, type PlanAssignment, type PlanCase, type PlanOptions } from '../../src/domain/distribution/plan.ts'
import { lotDocId, materialIdFor, materialOf } from '../../src/domain/distribution/types.ts'

const pad = (n: number) => String(n).padStart(6, '0')
const cases = (from: number, n: number, size = (i: number) => 200e6 + (i % 7) * 50e6): PlanCase[] =>
  Array.from({ length: n }, (_, i) => ({ case_id: `DIANA__X005_V${pad(from + i)}__v1`, video_id: `X005_V${pad(from + i)}`, video_size: size(i) }))
const E01 = { uid: 'u1', code: 'E01' }, E02 = { uid: 'u2', code: 'E02' }, E03 = { uid: 'u3', code: 'E03' }
const base: PlanOptions = { method: 'equal', perCase: 1, seed: 'L02', sample: null, onlyUndistributed: true, countPending: true }
const asAssignments = (pairs: { case_id: string; rater_uid: string }[], status = 'assigned'): PlanAssignment[] => pairs.map((p) => ({ ...p, status }))
const count = (plan: ReturnType<typeof planDistribution>) => Object.fromEntries(plan.raters.map((r) => [r.code, r.added]))

describe('distribución de participantes', () => {
  const first = cases(139, 77)

  test('77 participantes entre dos evaluadores: 39 y 38, cada uno una sola vez', () => {
    const plan = planDistribution(first, [], [E01, E02], base)
    expect(count(plan)).toEqual({ E01: 39, E02: 38 })
    expect(new Set(plan.pairs.map((p) => p.case_id)).size).toBe(77)
    expect(plan.pairs).toHaveLength(77)
    expect(plan.raters.reduce((a, r) => a + r.bytes, 0)).toBe(first.reduce((a, c) => a + c.video_size, 0))
  })

  test('previsualizar es reproducible y no depende del orden de entrada', () => {
    const a = planDistribution(first, [], [E01, E02], { ...base, method: 'random' })
    const b = planDistribution([...first].reverse(), [], [E02, E01], { ...base, method: 'random' })
    expect(b.pairs).toEqual(a.pairs)
    const c = planDistribution(first, [], [E01, E02], { ...base, method: 'random', seed: 'otra' })
    expect(c.pairs).not.toEqual(a.pairs)
    expect(count(c)).toEqual({ E01: 39, E02: 38 })
  })

  test('muestra piloto de 12 para una tercera evaluadora, reproducible con la semilla', () => {
    const assigned = asAssignments(planDistribution(first, [], [E01, E02], base).pairs)
    const pilot = { ...base, sample: 12, onlyUndistributed: false, perCase: 2, seed: 'piloto-2026' }
    const plan = planDistribution(first, assigned, [E03], { ...pilot, method: 'same' })
    expect(plan.pairs).toHaveLength(12)
    expect(new Set(plan.pairs.map((p) => p.rater_code))).toEqual(new Set(['E03']))
    expect(planDistribution(first, assigned, [E03], { ...pilot, method: 'same' }).pairs).toEqual(plan.pairs)
    expect(planDistribution(first, assigned, [E03], { ...pilot, method: 'same', seed: 'x' }).pairs).not.toEqual(plan.pairs)
  })

  test('segunda entrega: 100 nuevos entre tres evaluadores (34/33/33); los anteriores no se tocan', () => {
    const assigned = asAssignments(planDistribution(first, [], [E01, E02], base).pairs, 'submitted')
    const all = [...first, ...cases(300, 100)]
    const plan = planDistribution(all, assigned, [E01, E02, E03], base)
    expect(count(plan)).toEqual({ E01: 34, E02: 33, E03: 33 })
    expect(plan.pairs.every((p) => Number(p.video_id.slice(-6)) >= 300)).toBe(true)
    expect(plan.skipped.filter((s) => s.reason === 'already_distributed')).toHaveLength(77)
  })

  test('la carga pendiente se compensa y puede ignorarse', () => {
    const pending = asAssignments(cases(900, 10).map((c) => ({ case_id: c.case_id, rater_uid: 'u1' })))
    const withPending = [...cases(900, 10), ...cases(1, 30)]
    expect(count(planDistribution(withPending, pending, [E01, E02], base))).toEqual({ E01: 10, E02: 20 })
    expect(count(planDistribution(withPending, pending, [E01, E02], { ...base, countPending: false }))).toEqual({ E01: 15, E02: 15 })
  })

  test('equilibrio por tamaño: la diferencia de bytes es menor que con el reparto por cantidad', () => {
    const uneven = cases(1, 40, (i) => (i < 10 ? 650e6 : 230e6))
    const gap = (p: ReturnType<typeof planDistribution>) => Math.abs(p.raters[0].bytes - p.raters[1].bytes)
    const byCount = planDistribution(uneven, [], [E01, E02], base)
    const bySize = planDistribution(uneven, [], [E01, E02], { ...base, method: 'size' })
    expect(gap(bySize)).toBeLessThanOrEqual(gap(byCount))
    expect(gap(bySize)).toBeLessThanOrEqual(650e6)
  })

  test('concordancia: dos evaluadores distintos por participante, repartiendo la carga', () => {
    const plan = planDistribution(cases(1, 30), [], [E01, E02, E03], { ...base, perCase: 2 })
    expect(plan.pairs).toHaveLength(60)
    const per = new Map<string, Set<string>>()
    for (const p of plan.pairs) per.set(p.case_id, (per.get(p.case_id) ?? new Set()).add(p.rater_uid))
    expect([...per.values()].every((s) => s.size === 2)).toBe(true)
    expect(count(plan)).toEqual({ E01: 20, E02: 20, E03: 20 })
  })

  test('idempotente: repetir la confirmación no propone duplicados; un caso completo no recibe más evaluadores', () => {
    const plan = planDistribution(first, [], [E01, E02], base)
    const again = planDistribution(first, asAssignments(plan.pairs), [E01, E02], { ...base, onlyUndistributed: false })
    expect(again.pairs).toEqual([])
    expect(again.skipped).toHaveLength(77)
  })

  test('cambio de evaluador: una asignación retirada deja el caso libre para otra persona', () => {
    const plan = planDistribution(first, [], [E01, E02], base)
    const moved = plan.pairs.filter((p) => p.rater_code === 'E02').slice(0, 5)
    const state = [...asAssignments(plan.pairs.filter((p) => !moved.includes(p))), ...asAssignments(moved, 'withdrawn')]
    const next = planDistribution(first, state, [E03], base)
    expect(next.pairs.map((p) => p.case_id).sort()).toEqual(moved.map((p) => p.case_id).sort())
  })

  test('sin evaluadores suficientes para la concordancia pedida, el caso se informa y no se asigna a medias', () => {
    const plan = planDistribution(cases(1, 3), [], [E01], { ...base, perCase: 2 })
    expect(plan.perCase).toBe(1)
    const two = planDistribution(cases(1, 3), asAssignments([{ case_id: cases(1, 1)[0].case_id, rater_uid: 'u1' }]), [E01, E02], { ...base, perCase: 3, onlyUndistributed: false })
    expect(two.pairs.every((p) => p.rater_uid === 'u2' || p.case_id !== cases(1, 1)[0].case_id)).toBe(true)
  })

  test('1.000 participantes y 4 evaluadores en menos de 200 ms', () => {
    const big = cases(1, 1000)
    const team = [E01, E02, E03, { uid: 'u4', code: 'E04' }]
    const start = performance.now()
    const plan = planDistribution(big, [], team, { ...base, method: 'size', perCase: 2 })
    expect(performance.now() - start).toBeLessThan(200)
    expect(plan.pairs).toHaveLength(2000)
  })
})

test('generador reproducible y barajado sin pérdidas', () => {
  const a = seededRandom('x'), b = seededRandom('x')
  expect([a(), a(), a()]).toEqual([b(), b(), b()])
  expect(shuffled([1, 2, 3, 4, 5], 's').sort()).toEqual([1, 2, 3, 4, 5])
})

test('identificadores de lote y material', () => {
  expect(lotDocId('DIANA', 'L02')).toBe('DIANA__L02')
  const id = materialIdFor('X005_V000139', 'a'.repeat(64), 'b'.repeat(64))
  expect(id).toBe(`X005_V000139__${'a'.repeat(16)}_${'b'.repeat(16)}`)
  const map = new Map([[id, { material_id: id }]])
  expect(materialOf(map, { video_id: 'X005_V000139', video_sha256: 'a'.repeat(64), csv_sha256: 'b'.repeat(64) })).toEqual({ material_id: id })
  expect(materialOf(map, { video_id: 'X005_V000139', video_sha256: 'a'.repeat(64), csv_sha256: 'c'.repeat(64) })).toBeNull()
})
