// Dependencia lateral de cada criterio. Clasificación técnica hecha sobre el
// Examiner Record Form (© 2019 PRO-ED), pendiente de validación especializada:
// docs/13_AUDITORIA_LATERALIDAD.md. No cambia el catálogo ni la puntuación.
import { UNKNOWN_LATERALITY, type Case, type Laterality, type LateralityAspect, type LateralitySource, type LateralityValue } from '../model.ts'
import type { CriterionId, SkillId } from './types.ts'

export const LATERALITY_VERSION = 'tgmd3-lat-prop.1'

export type LateralDependency =
  /** El criterio nombra la mano, el pie o el lado preferido: hace falta un registro. */
  | 'preferred_hand' | 'preferred_foot' | 'preferred_direction'
  /** Basta con ver qué lado ejecuta. */
  | 'performing_side'
  /** Relación con el lado contrario al que ejecuta; también se ve en el video. */
  | 'opposite_side'
  | 'none'

const DEPENDENCY: Partial<Record<string, LateralDependency>> = {
  hop__c4: 'preferred_foot', kick__c4: 'preferred_foot', strike_two_hands__c4: 'preferred_foot', strike_one_hand__c2: 'preferred_foot',
  strike_two_hands__c1: 'preferred_hand', strike_two_hands__c2: 'preferred_hand', strike_one_hand__c4: 'preferred_hand', underhand_throw__c1: 'preferred_hand',
  slide__c1: 'preferred_direction', slide__c2: 'preferred_direction', slide__c3: 'preferred_direction', slide__c4: 'preferred_direction',
  run__c4: 'performing_side', gallop__c2: 'performing_side', hop__c1: 'performing_side', hop__c2: 'performing_side', skip__c1: 'performing_side',
  kick__c3: 'performing_side', overhand_throw__c1: 'performing_side', underhand_throw__c4: 'performing_side',
  run__c1: 'opposite_side', skip__c2: 'opposite_side', overhand_throw__c2: 'opposite_side', overhand_throw__c3: 'opposite_side',
  overhand_throw__c4: 'opposite_side', underhand_throw__c2: 'opposite_side',
}

export const dependencyOf = (criterion: CriterionId | string): LateralDependency => DEPENDENCY[criterion] ?? 'none'

const ASPECT: Partial<Record<LateralDependency, LateralityAspect>> = { preferred_hand: 'hand', preferred_foot: 'foot', preferred_direction: 'direction' }
export const aspectOf = (criterion: CriterionId | string): LateralityAspect | null => ASPECT[dependencyOf(criterion)] ?? null

export const lateralityOf = (c: Pick<Case, 'laterality'>): Laterality => c.laterality ?? UNKNOWN_LATERALITY

export interface LateralReference {
  dependency: LateralDependency
  aspect: LateralityAspect | null
  value: LateralityValue | null
  source: LateralitySource | null
  /** `unresolved`: el criterio necesita una referencia que no existe. La regla de puntuación está pendiente. */
  status: 'not_required' | 'available' | 'unresolved'
}

export function referenceFor(criterion: CriterionId | string, laterality: Laterality): LateralReference {
  const dependency = dependencyOf(criterion)
  const aspect = aspectOf(criterion)
  if (!aspect) return { dependency, aspect, value: null, source: null, status: 'not_required' }
  const value = laterality[aspect]
  return { dependency, aspect, value, source: laterality[`${aspect}_source`], status: value === 'right' || value === 'left' ? 'available' : 'unresolved' }
}

export const skillNeedsLaterality = (skill: SkillId, criteria: readonly { id: string }[]) =>
  [...new Set(criteria.filter((c) => c.id.startsWith(`${skill}__`)).map((c) => aspectOf(c.id)).filter((a): a is LateralityAspect => a !== null))]

export const ASPECT_LABEL: Record<LateralityAspect, string> = { hand: 'Mano preferida', foot: 'Pie preferido', direction: 'Dirección preferida' }
export const VALUE_LABEL: Record<LateralityValue, string> = { right: 'derecha', left: 'izquierda', not_established: 'no establecida', unknown: 'sin registro' }
export const FOOT_VALUE_LABEL: Record<LateralityValue, string> = { right: 'derecho', left: 'izquierdo', not_established: 'no establecido', unknown: 'sin registro' }
export const valueLabel = (aspect: LateralityAspect, value: LateralityValue) => (aspect === 'foot' ? FOOT_VALUE_LABEL : VALUE_LABEL)[value]
export const SOURCE_LABEL: Record<LateralitySource, string> = { original_record: 'Ficha original', documented_observation: 'Observación documentada', unknown: 'Sin fuente' }

export function lateralityErrors(l: Laterality): string[] {
  return (['hand', 'foot', 'direction'] as const)
    .filter((a) => (l[a] === 'unknown') !== (l[`${a}_source`] === 'unknown'))
    .map((a) => `${ASPECT_LABEL[a]}: ${l[a] === 'unknown' ? 'quite la fuente o indique el valor' : 'indique de dónde procede el dato'}.`)
}
