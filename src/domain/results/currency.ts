// Qué registros son vigentes. Una sola definición para la interfaz, la
// adjudicación y las exportaciones.
import { canonicalSources, evaluationIdFor, sameSources, type Adjudication, type Assignment, type Case, type Evaluation } from '../model.ts'

export type NotCurrentReason = 'case_superseded' | 'assignment_withdrawn' | 'revision_replaced' | 'sources_changed' | 'draft' | 'case_missing'
export const REASON_NOT_CURRENT: Record<NotCurrentReason, string> = {
  case_superseded: 'Versión del caso sustituida',
  assignment_withdrawn: 'Asignación retirada',
  revision_replaced: 'Evaluación reabierta después',
  sources_changed: 'Cambiaron las evaluaciones de origen',
  draft: 'Sin cerrar',
  case_missing: 'Caso no encontrado',
}

/** Evaluaciones que corresponden hoy a un caso, estén o no enviadas. */
export function expectedSources(c: Pick<Case, 'case_id' | 'status'>, assignments: readonly Assignment[]) {
  const own = c.status === 'active' ? assignments.filter((a) => a.case_id === c.case_id && a.status !== 'withdrawn') : []
  return { ids: canonicalSources(own.map((a) => evaluationIdFor(a.case_id, a.rater_uid, a.revision))), complete: own.length > 0 && own.every((a) => a.status === 'submitted'), assignments: own }
}

/** Casos con 2 o 3 evaluadores vigentes y todas sus evaluaciones enviadas. */
export function adjudicable(cases: readonly Case[], assignments: readonly Assignment[]) {
  return cases.flatMap((c) => {
    const expected = expectedSources(c, assignments)
    return expected.complete && expected.ids.length >= 2 && expected.ids.length <= 3 ? [{ value: c, ...expected }] : []
  })
}

export function evaluationStatus(e: Evaluation, c: Case | undefined, a: Assignment | undefined): NotCurrentReason | null {
  if (!c) return 'case_missing'
  if (c.status !== 'active') return 'case_superseded'
  if (!a || a.status === 'withdrawn') return 'assignment_withdrawn'
  if (a.revision !== e.revision || a.status !== 'submitted') return 'revision_replaced'
  return e.status === 'submitted' ? null : 'draft'
}

/** Vigente solo si sus fuentes son exactamente todas las evaluaciones vigentes del caso. */
export function adjudicationStatus(a: Adjudication, c: Case | undefined, assignments: readonly Assignment[]): NotCurrentReason | null {
  if (!c) return 'case_missing'
  if (c.status !== 'active') return 'case_superseded'
  const expected = expectedSources(c, assignments)
  if (!expected.complete || !sameSources(a.based_on, expected.ids)) return 'sources_changed'
  return a.status === 'final' ? null : 'draft'
}

export interface Snapshot { cases: Case[]; assignments: Assignment[]; evaluations: Evaluation[]; adjudications: Adjudication[] }

/** Huella de lo que determina la vigencia; no incluye el avance de los borradores. */
export const validityKey = (s: Pick<Snapshot, 'cases' | 'assignments'>) => [
  ...s.cases.map((c) => `c/${c.case_id}/${c.status}/${c.selection_state}`),
  ...s.assignments.map((a) => `a/${a.assignment_id}/${a.status}/${a.revision}`),
].sort().join('\n')
