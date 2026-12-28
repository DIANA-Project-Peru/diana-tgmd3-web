import { expect, test } from 'vitest'
import { getCatalog } from '../../src/domain/tgmd3/catalog.ts'
import { aspectOf, dependencyOf, lateralityErrors, lateralityOf, referenceFor, skillNeedsLaterality } from '../../src/domain/tgmd3/laterality.ts'
import { UNKNOWN_LATERALITY } from '../../src/domain/model.ts'
import { scoreCase } from '../../src/domain/cases/score.ts'
import { criterionRows, recordsFrom } from '../../src/domain/export/export.ts'
import type { DecisionMap } from '../../src/domain/tgmd3/types.ts'
import { makeAssignment, makeCase, makeEvaluation } from './fixtures.ts'

const criteria = getCatalog().skills.flatMap((s) => s.criteria)
const by = (d: string) => criteria.filter((c) => dependencyOf(c.id) === d).map((c) => c.id)

test('clasificación de los 50 criterios: 12 con preferencia, 14 con lado visible, 24 sin lateralidad', () => {
  expect(by('preferred_hand')).toEqual(['strike_two_hands__c1', 'strike_two_hands__c2', 'strike_one_hand__c4', 'underhand_throw__c1'])
  expect(by('preferred_foot')).toEqual(['hop__c4', 'strike_two_hands__c4', 'strike_one_hand__c2', 'kick__c4'])
  expect(by('preferred_direction')).toEqual(['slide__c1', 'slide__c2', 'slide__c3', 'slide__c4'])
  expect([by('performing_side').length, by('opposite_side').length, by('none').length]).toEqual([8, 6, 24])
})
test('los criterios clasificados con preferencia son exactamente los que la nombran en el catálogo', () => {
  const named = criteria.filter((c) => /preferid/.test(`${c.es_text} ${c.key_conditions.join(' ')}`)).map((c) => c.id)
  expect(criteria.filter((c) => aspectOf(c.id)).map((c) => c.id)).toEqual(named)
})
test('la referencia solo se considera disponible con derecha o izquierda', () => {
  const l = { ...UNKNOWN_LATERALITY, hand: 'right', hand_source: 'original_record', foot: 'not_established', foot_source: 'original_record' } as const
  expect(referenceFor('underhand_throw__c1', l)).toMatchObject({ value: 'right', source: 'original_record', status: 'available' })
  expect(referenceFor('hop__c4', l)).toMatchObject({ value: 'not_established', status: 'unresolved' })
  expect(referenceFor('slide__c1', l)).toMatchObject({ value: 'unknown', status: 'unresolved' })
  expect(referenceFor('run__c1', l)).toMatchObject({ value: null, status: 'not_required' })
  expect(skillNeedsLaterality('strike_two_hands', criteria)).toEqual(['hand', 'foot'])
  expect(skillNeedsLaterality('overhand_throw', criteria)).toEqual([])
})
test('un valor exige fuente y una fuente exige valor', () => {
  expect(lateralityErrors(UNKNOWN_LATERALITY)).toEqual([])
  expect(lateralityErrors({ ...UNKNOWN_LATERALITY, hand: 'left' })).toHaveLength(1)
  expect(lateralityErrors({ ...UNKNOWN_LATERALITY, foot_source: 'original_record' })).toHaveLength(1)
})
test('la incertidumbre se exporta y no altera decisiones ni puntajes', () => {
  const c = makeCase()
  const ones = Object.fromEntries(c.required_slots.map((s) => [s, '1'])) as DecisionMap
  expect(scoreCase(c, ones).total.raw).toBe(100)
  const rows = criterionRows(recordsFrom({ cases: [c], assignments: [makeAssignment('A')], evaluations: [makeEvaluation('A', ones)], adjudications: [] }), { exported_at: 'x' })
  expect(rows.filter((r) => r.laterality_status === 'unresolved')).toHaveLength(24)
  expect(rows.every((r) => r.decision === '1')).toBe(true)
  const old = { ...c } as Partial<typeof c>
  delete old.laterality
  expect(lateralityOf(old as typeof c)).toEqual(UNKNOWN_LATERALITY)
})
