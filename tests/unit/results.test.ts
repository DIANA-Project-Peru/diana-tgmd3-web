// Regresiones de la auditoría de Codex sobre identidad y vigencia (P1 y P3).
import { describe, expect, test } from 'vitest'
import { adjudicationIdFor, evaluationIdFor, sameSources, type Adjudication, type Assignment, type Evaluation } from '../../src/domain/model.ts'
import { adjudicable, adjudicationStatus, evaluationStatus, validityKey } from '../../src/domain/results/currency.ts'
import { assignmentRows, criterionRows, inScope, manifest, participantRows, recordsFrom, toCsv, toJson } from '../../src/domain/export/export.ts'
import { crc32, zip } from '../../src/domain/export/zip.ts'
import { agreedDecisions, compareDecisions, materialRequired } from '../../src/domain/comparison/compare.ts'
import { parseCsv } from '../../src/domain/segmentation/csv.ts'
import type { DecisionMap } from '../../src/domain/tgmd3/types.ts'
import { makeAssignment, makeCase, makeEvaluation } from './fixtures.ts'

const c = makeCase()
const X = { exported_at: '2026-01-02T00:00:00.000Z' }
const ones = Object.fromEntries(c.required_slots.map((s) => [s, '1'])) as DecisionMap
const id = (...sources: [string, number][]) => adjudicationIdFor(c.case_id, sources.map(([u, r]) => evaluationIdFor(c.case_id, u, r)))
const adjudication = (sources: [string, number][], over: Partial<Adjudication> = {}): Adjudication => ({
  adjudication_id: id(...sources), case_id: c.case_id, campaign_id: c.campaign_id, video_id: c.video_id, based_on: sources.map(([u, r]) => evaluationIdFor(c.case_id, u, r)).sort(),
  adjudicator_uid: 'z', adjudicator_code: 'ADJ', catalog_version: c.catalog_version, scoring_version: 's', final_decisions: ones, justifications: {}, material: null,
  application_version: 't', status: 'final', seq: 1, audit_ref: null, ...over,
})

describe('identidad de adjudicaciones', () => {
  // La fórmula de 0.1.0 sumaba revisiones: estos cinco conjuntos daban solo adj2 y adj3.
  const old = (...sources: [string, number][]) => sources.reduce((n, [, r]) => n + r, 0)
  const sets: [string, number][][] = [[['A', 1], ['B', 1]], [['A', 1], ['C', 1]], [['A', 1], ['B', 2]], [['A', 2], ['B', 1]], [['A', 1], ['B', 1], ['C', 1]]]
  test('sustituir, añadir, retirar o reabrir da siempre otra identidad', () => {
    expect(new Set(sets.map((s) => old(...s))).size).toBe(2)
    expect(new Set(sets.map((s) => id(...s))).size).toBe(5)
  })
  test('no depende del orden y sí del caso y su versión', () => {
    expect(id(['A', 1], ['B', 2])).toBe(id(['B', 2], ['A', 1]))
    const ids = [evaluationIdFor('X__v1', 'A', 1), evaluationIdFor('X__v1', 'B', 1)]
    expect(adjudicationIdFor('X__v1', ids)).not.toBe(adjudicationIdFor('X__v2', ids))
    expect(sameSources(['b', 'a'], ['a', 'b'])).toBe(true)
    expect(sameSources(['a', 'b'], ['a', 'b', 'c'])).toBe(false)
  })
  test('coincide con SHA-256 estándar, que recalculan las reglas', () => {
    expect(id(['A', 1], ['B', 1])).toMatch(/^SYN__SYN_0001__v1__adj_[0-9a-f]{64}$/)
  })
})

describe('vigencia', () => {
  const [A, B, C] = ['A', 'B', 'C'].map((u) => makeAssignment(u))
  const status = (assignments: Assignment[], a = adjudication([['A', 1], ['B', 1]])) => adjudicationStatus(a, c, assignments)
  test('solo con las fuentes exactas', () => {
    expect(status([A, B])).toBeNull()
    expect(status([B, A])).toBeNull()
    expect(status([A, B, C])).toBe('sources_changed')
    expect(status([A, B, { ...C, status: 'assigned' }])).toBe('sources_changed')
    expect(status([A, { ...B, status: 'withdrawn' }, C])).toBe('sources_changed')
    expect(status([A, { ...B, status: 'withdrawn' }])).toBe('sources_changed')
    expect(status([A, { ...B, status: 'reopened', revision: 2 }])).toBe('sources_changed')
    expect(status([A, { ...B, revision: 2 }])).toBe('sources_changed')
    expect(status([{ ...A, revision: 2 }, B], adjudication([['A', 1], ['B', 2]]))).toBe('sources_changed')
    expect(adjudicationStatus(adjudication([['A', 1], ['B', 1]]), { ...c, status: 'superseded' }, [A, B])).toBe('case_superseded')
    expect(status([A, B], adjudication([['A', 1], ['B', 1]], { status: 'draft' }))).toBe('draft')
  })
  test('un registro antiguo con id por suma no se confunde: cuenta su based_on', () => {
    expect(status([A, C], adjudication([['A', 1], ['B', 1]], { adjudication_id: `${c.case_id}__adj2` }))).toBe('sources_changed')
  })
  test('evaluaciones: retirada, reabierta y versión sustituida', () => {
    const e = makeEvaluation('A', ones)
    expect(evaluationStatus(e, c, A)).toBeNull()
    expect(evaluationStatus(e, c, { ...A, status: 'withdrawn' })).toBe('assignment_withdrawn')
    expect(evaluationStatus(e, c, { ...A, status: 'in_progress', revision: 2 })).toBe('revision_replaced')
    expect(evaluationStatus(e, { ...c, status: 'superseded' }, A)).toBe('case_superseded')
  })
  test('adjudicable: 2 o 3 vigentes y ninguno pendiente', () => {
    const n = (...a: Assignment[]) => adjudicable([c], a).length
    expect([n(A), n(A, B), n(A, B, C), n(A, B, C, makeAssignment('D')), n(A, { ...B, status: 'in_progress' }), n(A, { ...B, status: 'withdrawn' })]).toEqual([0, 1, 1, 0, 0, 0])
  })
  test('la huella de vigencia ignora el avance, pero no una reapertura', () => {
    const s = { cases: [c], assignments: [A, B] }
    expect(validityKey(s)).toBe(validityKey({ cases: [c], assignments: [{ ...B, decided: 3, updated_at: 'x' }, A] }))
    expect(validityKey(s)).not.toBe(validityKey({ cases: [c], assignments: [A, { ...B, status: 'reopened', revision: 2 }] }))
  })
})

describe('exportación por conjuntos', () => {
  const B2: DecisionMap = { ...ones, [c.required_slots[0]]: '0' }
  const snapshot = (assignments: Assignment[], evaluations: Evaluation[], adjudications: Adjudication[] = []) => ({ cases: [c], assignments, evaluations, adjudications })
  const s = snapshot(
    [makeAssignment('A'), makeAssignment('B', { status: 'withdrawn' }), makeAssignment('C', { incident: 'corte' })],
    [makeEvaluation('A', ones), makeEvaluation('B', ones), makeEvaluation('C', B2)],
    [adjudication([['A', 1], ['B', 1]]), adjudication([['A', 1], ['C', 1]])])
  const pick = (k: 'current' | 'adjudicated' | 'historical') => recordsFrom(s).filter(inScope(k)).map((r) => [r.record_type, r.rater_code, r.not_current])
  test('vigentes, adjudicados e históricos no se mezclan ni pierden registros', () => {
    expect(pick('current')).toEqual([['evaluation', 'A', null], ['evaluation', 'C', null]])
    expect(pick('adjudicated')).toEqual([['adjudication', 'ADJ', null]])
    expect(pick('historical')).toEqual([['evaluation', 'B', 'assignment_withdrawn'], ['adjudication', 'ADJ', 'sources_changed']])
    expect(recordsFrom(s)).toHaveLength(5)
  })
  test('trazabilidad y coherencia entre CSV y JSON', () => {
    const own = recordsFrom(s).filter(inScope('current'))
    const [header, ...rows] = parseCsv(toCsv(criterionRows(own, X)))
    for (const h of ['exported_at', 'export_version', 'application_version', 'campaign_id', 'case_version', 'evaluation_revision', 'segmentation_revision', 'catalog_version', 'scoring_version', 'record_type', 'is_current', 'based_on']) expect(header).toContain(h)
    const json = JSON.parse(toJson(own, X)).records as { record_id: string; decisions: DecisionMap; scores: { total: { raw: number } } }[]
    const at = (r: string[], h: string) => r[header.indexOf(h)]
    for (const r of rows) expect(json.find((j) => j.record_id === at(r, 'record_id'))!.decisions[`${at(r, 'criterion_id')}__t${at(r, 'trial')}` as keyof DecisionMap]).toBe(at(r, 'decision'))
    expect(participantRows(own, X).map((r) => r.total_score)).toEqual(json.map((j) => j.scores.total.raw))
  })
  test('tiempo transcurrido y activo por separado', () => {
    expect(participantRows(recordsFrom(s).filter(inScope('current')), X)[0]).toMatchObject({ elapsed_sec: 3600, active_sec: 600, decisions_1: 100, decisions_not_observable: 0 })
  })
  test('manifiesto: recuentos y avisos', () => {
    const m = manifest(s, X, 'SYN', '9', [])
    expect(m.counts).toMatchObject({ participants: 1, evaluators: 2, expected_evaluations: 2, current_evaluations: 2, current_adjudications: 1, historical_records: 2, incomplete_participants: 0, participants_with_discrepancies: 1, incidents: 1 })
    expect(m.consistency_notes.join(' ')).toMatch(/dejaron de ser vigentes.*: 1/)
    const open = manifest(snapshot([makeAssignment('A'), makeAssignment('C')], s.evaluations), X, 'SYN', '9', [])
    expect(open.consistency_notes.join(' ')).toMatch(/discrepancias sin revisión vigente: SYN_0001/)
    expect(assignmentRows(s, X).map((r) => [r.evaluator_id, r.assignment_status, r.incident])).toEqual([['A', 'submitted', ''], ['B', 'withdrawn', ''], ['C', 'submitted', 'corte']])
  })
  test('ZIP: CRC conocido y contenido reproducible', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
    expect(zip([{ name: 'ñ.txt', text: 'hola' }])).toEqual(zip([{ name: 'ñ.txt', text: 'hola' }]))
  })
})

test('el video es necesario con discrepancias o al cambiar un acuerdo', () => {
  const slots = c.required_slots.slice(0, 2)
  const equal = compareDecisions(slots, [ones, ones])
  expect(materialRequired(equal, agreedDecisions(equal))).toBe(false)
  expect(materialRequired(equal, { ...agreedDecisions(equal), [slots[0]]: '0' })).toBe(true)
  expect(materialRequired(compareDecisions(slots, [ones, { ...ones, [slots[0]]: '0' }]), {})).toBe(true)
})

describe('cola de revisión: individual, concordancia y sin definir', async () => {
  const { reviewQueue, reviewMode, reviewStatus } = await import('../../src/domain/results/currency.ts')
  const c = (n: number) => ({ ...makeCase(), case_id: `S__V${n}__v1`, video_id: `V${n}` })
  const a = (n: number, uid: string, status: string, revision = 1) => ({ assignment_id: `S__V${n}__v1__${uid}`, case_id: `S__V${n}__v1`, rater_uid: uid, revision, status }) as never
  const cases = [c(1), c(2), c(3), c(4), c(5), c(6)]
  const assignments = [a(1, 'u1', 'submitted'), a(2, 'u1', 'submitted'), a(3, 'u1', 'submitted'), a(3, 'u2', 'submitted'), a(4, 'u1', 'submitted'), a(5, 'u1', 'reopened', 2), a(6, 'u1', 'submitted'), a(6, 'u2', 'in_progress')]
  const planned = new Map<string, number | undefined>([['S__V1__v1', 1], ['S__V2__v1', 2], ['S__V3__v1', 2], ['S__V5__v1', 1], ['S__V6__v1', 2]])
  const rows = new Map(reviewQueue(cases, assignments, planned).map((r) => [r.value.video_id, [r.mode, r.state, r.ids.length]]))
  test('estados', () => {
    expect(rows.get('V1')).toEqual(['individual', 'ready', 1])
    expect(rows.get('V2')).toEqual(['concordance', 'waiting', 1])
    expect(rows.get('V3')).toEqual(['concordance', 'ready', 2])
    expect(rows.get('V4')).toEqual(['undefined', 'undefined', 1])
    expect(rows.get('V5')).toEqual(['individual', 'waiting', 1])
    expect(rows.get('V6')).toEqual(['concordance', 'waiting', 2])
    expect(reviewMode(undefined, 2)).toBe('concordance')
  })
  test('una revisión individual deja de ser vigente si cambia el diseño o la evaluación', () => {
    const review = { evaluation_id: 'S__V1__v1__u1__r1', status: 'final' } as never
    expect(reviewStatus(review, c(1), assignments, 1)).toBeNull()
    expect(reviewStatus(review, c(1), assignments, 2)).toBe('sources_changed')
    expect(reviewStatus(review, c(1), [a(1, 'u1', 'reopened', 2)], 1)).toBe('sources_changed')
    expect(reviewStatus(review, { ...c(1), status: 'superseded' }, assignments, 1)).toBe('case_superseded')
  })
})
