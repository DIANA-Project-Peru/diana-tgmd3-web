import type { Assignment, Case } from '../../domain/model.ts'

/** Casos vigentes con 2 o 3 evaluadores y todas las evaluaciones enviadas. */
export function adjudicable(cases: readonly Case[], assignments: readonly Assignment[]) {
  return cases.flatMap((c) => {
    if (c.status !== 'active') return []
    const own = assignments.filter((a) => a.case_id === c.case_id && a.status !== 'withdrawn')
    return own.length >= 2 && own.length <= 3 && own.every((a) => a.status === 'submitted') ? [{ value: c, assignments: own }] : []
  })
}
