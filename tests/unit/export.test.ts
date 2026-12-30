import { expect, test } from 'vitest'
import { parseCsv } from '../../src/domain/segmentation/csv.ts'
import { criterionRows, pairRows, participantRows, skillRows, toCsv, toJson, type ExportRecord } from '../../src/domain/export/export.ts'
import type { DecisionMap } from '../../src/domain/tgmd3/types.ts'
import { makeCase } from './fixtures.ts'

const X = { exported_at: '2026-01-01T00:00:00.000Z' }
const record = (id: string, decisions: DecisionMap, c = makeCase(), over: Partial<ExportRecord> = {}): ExportRecord => ({
  record_type: 'evaluation', record_id: `${c.case_id}__${id}__r1`, rater_code: id, revision: 1, status: 'submitted', scoring_version: 's', guidance_version: 'g',
  decisions, evidence: {}, notes: {}, based_on: [], application_version: 't', active_sec: null, not_current: null, created_at: 'NA', updated_at: 'NA', submitted_at: 'NA', case: c, ...over,
})
const ones = (c = makeCase()) => Object.fromEntries(c.required_slots.map((s) => [s, '1'])) as DecisionMap

test('por criterio: 100 filas con faltantes explícitos, nunca 0', () => {
  const c = makeCase({ hop: 0 })
  c.selection.hop = { status: 'not_administered', t1: null, t2: null, discarded: {}, note: '' }
  c.selection.run = { ...c.selection.run, t2: null, note: 'truncado', discarded: { 2: 'incomplete' } }
  const rows = criterionRows([record('E1', { run__c1__t1: 'NO:occluded', run__c2__t1: '0' }, c)], X)
  expect(rows).toHaveLength(100)
  const at = (criterion: string, trial: number) => rows.find((r) => r.criterion_id === criterion && r.trial === trial)!
  expect([at('run__c1', 1).decision, at('run__c1', 1).reason]).toEqual(['NO', 'occluded'])
  expect(at('run__c2', 1).decision).toBe('0')
  expect(at('run__c3', 1).decision).toBe('PENDIENTE')
  expect([at('run__c1', 2).decision, at('run__c1', 2).start_sec]).toEqual(['AUSENTE', 'NA'])
  expect(at('hop__c1', 1).decision).toBe('NO_ADMINISTRADA')
})

test('por habilidad y participante', () => {
  const full = record('E1', ones())
  expect(skillRows([full], X)[0]).toMatchObject({ trial_1_score: 4, trial_2_score: 4, raw_score: 8, max_score: 8, available_repeats: 2 })
  expect(participantRows([full], X)[0]).toMatchObject({ locomotor_score: 46, ball_skills_score: 54, total_score: 100, computable: 1 })
  const partial = record('E1', { ...ones(), run__c1__t2: 'NO:other' })
  expect(skillRows([partial], X)[0]).toMatchObject({ trial_1_score: 4, trial_2_score: 'NA', raw_score: 'NA', missing_causes: 'not_observable' })
  expect(participantRows([partial], X)[0]).toMatchObject({ locomotor_score: 'NA', ball_skills_score: 54, total_score: 'NA', administratively_complete: 1, computable: 0 })
})

test('CSV reversible, seguro ante fórmulas y reproducible', () => {
  const a = record('E1', ones(), makeCase(), { notes: { run: '=1+1, "x"\nótra' } })
  const b = record('E2', ones())
  const csv = toCsv(skillRows([a, b], X))
  expect(csv).toBe(toCsv(skillRows([b, a], X)))
  const [header, first] = parseCsv(csv)
  expect(first[header.indexOf('skill_note')]).toBe('\'=1+1, "x"\nótra')
  expect(parseCsv(csv)).toHaveLength(27)
  expect(toJson([a, b], X)).toBe(toJson([b, a], X))
  expect(JSON.parse(toJson([a], X)).records[0].scores.total.raw).toBe(100)
})

test('pares para concordancia: solo evaluaciones vigentes del mismo caso', () => {
  const rows = pairRows([record('E1', ones()), record('E2', { ...ones(), run__c1__t1: '0' }), record('E3', ones(), makeCase(), { not_current: 'revision_replaced' })])
  expect(rows).toHaveLength(100)
  expect(rows.filter((r) => r.agree === 0)).toHaveLength(1)
})

test('contrato .3: conserva todas las columnas de .2 en el mismo orden y añade cinco al final', () => {
  const V2 = ['campaign_id', 'video_id', 'case_version', 'record_type', 'record_id', 'evaluator_id', 'evaluation_revision', 'status', 'is_current', 'not_current_reason',
    'locomotor_score', 'locomotor_max', 'ball_skills_score', 'ball_skills_max', 'total_score', 'total_max', 'administratively_complete', 'computable', 'pending_decisions',
    'incomplete_skills', 'decisions_1', 'decisions_0', 'decisions_not_observable', 'elapsed_sec', 'active_sec', 'preferred_hand', 'preferred_foot', 'preferred_direction',
    'case_status', 'based_on', 'video_sha256', 'segmentation_sha256', 'segmentation_contract', 'segmentation_revision', 'catalog_version', 'scoring_version', 'guidance_version',
    'created_at', 'updated_at', 'submitted_at', 'application_version', 'export_version', 'exported_at']
  const columns = Object.keys(participantRows([record('E1', ones())], X)[0])
  expect(columns.slice(0, V2.length)).toEqual(V2)
  expect(columns.slice(V2.length)).toEqual(['study_id', 'round_kind', 'lot_id', 'review_mode', 'review_outcome'])
  const row = participantRows([record('E1', ones(), makeCase(), { lot_id: 'L02', review_mode: 'individual' })], { ...X, study_id: 'DIANA', round_kind: 'pilot' })[0]
  expect(row).toMatchObject({ study_id: 'DIANA', round_kind: 'pilot', lot_id: 'L02', review_mode: 'individual', review_outcome: 'NA', export_version: 'diana-tgmd3-export.3' })
})

test('revisión individual: exporta las decisiones originales con los cambios justificados y no altera la evaluación', async () => {
  const { fromReview, inScope, recordsFrom } = await import('../../src/domain/export/export.ts')
  const c = makeCase()
  const original = { evaluation_id: `${c.case_id}__u1__r1`, case_id: c.case_id, rater_uid: 'u1', rater_code: 'E1', revision: 1, status: 'submitted', decisions: ones(c) } as never
  const review = { review_id: `${c.case_id}__u1__r1__rev`, case_id: c.case_id, evaluation_id: `${c.case_id}__u1__r1`, reviewer_code: 'R1', outcome: 'revised',
    comments: 'Revisar talón', revised_decisions: { run__c1__t1: '0' }, justifications: { run__c1__t1: 'Apoya la punta' }, status: 'final', scoring_version: 's' } as never
  const exported = fromReview(review, original, c, null)
  expect(exported).toMatchObject({ record_type: 'review', based_on: [`${c.case_id}__u1__r1`], review_outcome: 'revised', review_mode: 'individual' })
  expect(exported.decisions.run__c1__t1).toBe('0')
  expect(exported.decisions.run__c2__t1).toBe('1')
  expect((original as { decisions: DecisionMap }).decisions.run__c1__t1).toBe('1')
  expect(inScope('adjudicated')(exported)).toBe(true)
  expect(inScope('current')(exported)).toBe(false)
  const assignment = { assignment_id: `${c.case_id}__u1`, case_id: c.case_id, rater_uid: 'u1', revision: 1, status: 'submitted', lot_id: 'L01' } as never
  const records = recordsFrom({ cases: [c], assignments: [assignment], evaluations: [original], adjudications: [], reviews: [review], planned: new Map([[c.case_id, 1]]) })
  expect(records.map((r) => [r.record_type, r.not_current, r.lot_id ?? null])).toEqual([['evaluation', null, 'L01'], ['review', null, null]])
  // Si la evaluación se reabre, la revisión deja de ser vigente.
  const reopened = recordsFrom({ cases: [c], assignments: [{ ...(assignment as object), revision: 2, status: 'reopened' } as never], evaluations: [original], adjudications: [], reviews: [review], planned: new Map([[c.case_id, 1]]) })
  expect(reopened.find((r) => r.record_type === 'review')?.not_current).toBe('sources_changed')
})
