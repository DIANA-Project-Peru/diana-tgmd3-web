import { describe, expect, test } from 'vitest'
import { CATALOG_VERSION, getCatalog, SKILL_IDS, slotKeysFor, subtestMax, totalMax } from '../../src/domain/tgmd3/catalog.ts'
import { guidanceFor } from '../../src/domain/tgmd3/guidance.ts'
import type { Decision, DecisionMap, SlotKey } from '../../src/domain/tgmd3/types.ts'
import { scoreCase } from '../../src/domain/cases/score.ts'
import { initialSelection, requiredSlots, selectionErrors } from '../../src/domain/cases/selection.ts'
import { adjudicationErrors, agreedDecisions, agreement, compareDecisions } from '../../src/domain/comparison/compare.ts'
import { makeCase } from './fixtures.ts'

const SLOTS = slotKeysFor(SKILL_IDS)
const all = (v: Decision, slots: readonly SlotKey[] = SLOTS): DecisionMap => Object.fromEntries(slots.map((s) => [s, v]))

describe('catálogo', () => {
  test('13 habilidades, 50 criterios, 100 decisiones, 46 + 54', () => {
    const { skills } = getCatalog()
    expect(skills).toHaveLength(13)
    expect(skills.flatMap((s) => s.criteria)).toHaveLength(50)
    expect(SLOTS).toHaveLength(100)
    expect([subtestMax('locomotor'), subtestMax('ball_skills'), totalMax()]).toEqual([46, 54, 100])
    expect(skills.map((s) => s.criteria.length)).toEqual([4, 4, 4, 3, 4, 4, 5, 4, 3, 3, 4, 4, 4])
  })
  test('cada criterio tiene guía y su traducción sigue marcada como propuesta', () => {
    for (const c of getCatalog().skills.flatMap((s) => s.criteria)) {
      expect(guidanceFor(c.id), c.id).toBeDefined()
      expect(c.translation_status).toBe('proposed')
    }
    expect(() => getCatalog('otra')).toThrow()
    expect(CATALOG_VERSION).toMatch(/prop/)
  })
})

describe('puntuación', () => {
  const c = makeCase()
  test('todo cumple = 100; todo incumple = 0', () => {
    expect(scoreCase(c, all('1')).total.raw).toBe(100)
    const zero = scoreCase(c, all('0'))
    expect([zero.total.raw, zero.subtests.locomotor.raw, zero.computable]).toEqual([0, 0, true])
  })
  test('locomoción 46 y pelota 54, por separado', () => {
    const loco = slotKeysFor(SKILL_IDS.slice(0, 6))
    const r = scoreCase(c, { ...all('0'), ...all('1', loco) })
    expect([r.subtests.locomotor.raw, r.subtests.ball_skills.raw]).toEqual([46, 0])
    const p = scoreCase(c, all('1', slotKeysFor(SKILL_IDS.slice(6))))
    expect([p.subtests.locomotor.raw, p.subtests.ball_skills.raw, p.total.raw]).toEqual([null, 54, null])
  })
  test('un criterio no observable deja sin puntaje solo a sus niveles superiores', () => {
    const r = scoreCase(c, { ...all('1'), run__c1__t1: 'NO:occluded' })
    expect(r.administratively_complete).toBe(true)
    expect(r.computable).toBe(false)
    expect(r.skills[0].raw).toBeNull()
    expect(r.skills[1].raw).toBe(8)
    expect([r.subtests.locomotor.raw, r.subtests.ball_skills.raw, r.total.raw]).toEqual([null, 54, null])
  })
  test('una evaluación incompleta conserva las habilidades terminadas', () => {
    const r = scoreCase(c, all('1', slotKeysFor(['run'])))
    expect([r.skills[0].raw, r.skills[1].raw, r.unscored_required]).toEqual([8, null, 92])
  })
  test('vectores T1/T2 del modelo científico v3', () => {
    const run = (t1: string, t2: string) => Object.fromEntries([...t1].flatMap((v, i) => [[`run__c${i + 1}__t1`, v], [`run__c${i + 1}__t2`, t2[i]]])) as DecisionMap
    expect(scoreCase(c, run('1000', '1111')).skills[0].raw).toBe(5)
    expect(scoreCase(c, run('1010', '0101')).skills[0].raw).toBe(4)
  })
})

describe('selección de intentos', () => {
  test('automática solo con dos elegibles; nunca elige entre tres ni usa no elegibles', () => {
    const c = makeCase({ kick: 3, hop: 1, slide: 0 })
    expect(c.selection.run).toMatchObject({ status: 'administered', t1: '1', t2: '2' })
    for (const id of ['kick', 'hop', 'slide'] as const) expect(c.selection[id]).toMatchObject({ status: 'pending', t1: null, t2: null })
    expect(c.required_slots).toHaveLength(100 - 8 * 3)
  })
  test('exige justificar descartes, ausencias y orden temporal', () => {
    const c = makeCase({ kick: 3 })
    const [a, b, d] = c.segments.filter((s) => s.skill === 'kick').map((s) => s.id)
    const put = (kick: object) => ({ ...c.selection, kick: { status: 'administered', t1: a, t2: d, discarded: {}, note: '', ...kick } }) as typeof c.selection
    expect(selectionErrors(put({}), c.segments).kick).toHaveLength(1)
    expect(selectionErrors(put({ discarded: { [b]: 'interrupted' } }), c.segments)).toEqual({})
    expect(selectionErrors(put({ t1: d, t2: a, discarded: { [b]: 'practice' } }), c.segments).kick![0]).toMatch(/anterior/)
    expect(selectionErrors(put({ t2: null, discarded: { [b]: 'practice', [d]: 'incomplete' } }), c.segments).kick![0]).toMatch(/motivo/)
    expect(requiredSlots(put({ discarded: { [b]: 'interrupted' } }))).toHaveLength(100)
  })
  test('intento ausente y habilidad no administrada no son ceros', () => {
    const c = makeCase({ hop: 0 })
    const selection = { ...c.selection, hop: { status: 'not_administered' as const, t1: null, t2: null, discarded: {}, note: '' } }
    const slots = requiredSlots(selection)
    expect(slots).toHaveLength(92)
    const r = scoreCase({ ...c, selection }, all('1', slots))
    expect([r.administratively_complete, r.total.raw, r.subtests.ball_skills.raw]).toEqual([true, null, 54])
    expect(r.skills[2].missing[0].cause).toBe('skill_not_administered')
  })
  test('no depende del orden de los segmentos', () => {
    const c = makeCase()
    expect(initialSelection([...c.segments].reverse())).toEqual(c.selection)
  })
})

describe('comparación y adjudicación', () => {
  const slots = SLOTS.slice(0, 4)
  const a = { [slots[0]]: '1', [slots[1]]: '0', [slots[2]]: 'NO:occluded', [slots[3]]: '1' } as DecisionMap
  const b = { [slots[0]]: '1', [slots[1]]: '1', [slots[2]]: 'NO:other', [slots[3]]: '1' } as DecisionMap
  test('discrepancias, acuerdos propuestos y justificación obligatoria', () => {
    const cmp = compareDecisions(slots, [a, b])
    expect(cmp.map((c) => c.discrepant)).toEqual([false, true, true, false])
    const agreed = agreedDecisions(cmp)
    expect(Object.keys(agreed)).toEqual([slots[0], slots[3]])
    expect(adjudicationErrors(cmp, agreed, {}).undecided).toEqual([slots[1], slots[2]])
    const final = { ...agreed, [slots[1]]: '1', [slots[2]]: '0', [slots[3]]: '0' } as DecisionMap
    expect(adjudicationErrors(cmp, final, { [slots[1]]: 'ok' }).unjustified).toEqual([slots[2], slots[3]])
  })
  test('kappa de Cohen: caso conocido, sin variación y exclusiones', () => {
    const pairs = [...Array(20).fill(['1', '1']), ...Array(5).fill(['1', '0']), ...Array(10).fill(['0', '1']), ...Array(15).fill(['0', '0'])] as [Decision, Decision][]
    const r = agreement([...pairs, ['NO:other', '1'], [null, '0']])
    expect(r).toMatchObject({ n: 50, excluded: 2, percent: 0.7 })
    expect(r.kappa).toBeCloseTo(0.4, 10)
    expect(agreement([['1', '1']]).kappa).toBeNull()
    expect(agreement([]).percent).toBeNull()
  })
})
