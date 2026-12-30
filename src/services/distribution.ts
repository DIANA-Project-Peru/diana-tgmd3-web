import { FieldPath, serverTimestamp, writeBatch } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import { assignmentIdFor, type Assignment, type Campaign, type Case, type UserProfile } from '../domain/model.ts'
import type { PlannedPair } from '../domain/distribution/plan.ts'
import type { Lot } from '../domain/distribution/types.ts'
import { newAssignment } from './cases.ts'
import { addToLot } from './lots.ts'
import { getOne, ref } from './refs.ts'

export interface ApplyProgress { done: number; total: number; skipped: number }

/**
 * Confirma una distribución previsualizada. Cada pareja va en su propio lote de
 * escritura (asignación + plantel), así que una interrupción deja lo hecho
 * completo y lo pendiente intacto. Repetirla no duplica: las parejas existentes
 * se omiten y el identificador de la asignación es determinista.
 */
export async function applyDistribution(actor: UserProfile, campaign: Campaign, cases: readonly Case[], pairs: readonly PlannedPair[], options: {
  lot: Lot | null; planned: ReadonlyMap<string, 1 | 2 | 3> | null; existing: readonly Assignment[]; onProgress?: (p: ApplyProgress) => void
}): Promise<ApplyProgress> {
  const byCase = new Map(cases.map((c) => [c.case_id, c]))
  const have = new Set(options.existing.map((a) => a.assignment_id))
  if (options.lot) await addToLot(options.lot, [...new Set(pairs.map((p) => p.video_id))])
  const delegated = new Set(cases.filter((c) => c.selection_delegate).map((c) => c.case_id))
  const progress: ApplyProgress = { done: 0, total: pairs.length, skipped: 0 }
  for (const pair of pairs) {
    const c = byCase.get(pair.case_id)
    const id = assignmentIdFor(pair.case_id, pair.rater_uid)
    if (!c || c.status !== 'active' || have.has(id) || (await getOne<Assignment>('assignments', id))) {
      progress.skipped += 1
    } else {
      const batch = writeBatch(db)
      const data = { ...newAssignment(actor, c, pair.rater_uid, pair.rater_code), ...(options.lot ? { lot_id: options.lot.lot_id } : {}) }
      batch.set(ref('assignments', id), { ...data, created_at: serverTimestamp(), updated_at: serverTimestamp() })
      const roster: unknown[] = [new FieldPath('raters', pair.rater_uid), 1, 'changed', pair.rater_uid, 'updated_at', serverTimestamp()]
      const planned = options.planned?.get(c.case_id)
      if (planned) roster.push('planned', planned)
      batch.update(ref('rosters', c.case_id), ...(roster as [FieldPath, unknown]))
      if (campaign.selection_mode === 'rater' && c.selection_state === 'pending' && !delegated.has(c.case_id)) {
        batch.update(ref('cases', c.case_id), { selection_delegate: pair.rater_uid, updated_at: serverTimestamp() })
        delegated.add(c.case_id)
      }
      await batch.commit()
      have.add(id)
    }
    progress.done += 1
    options.onProgress?.({ ...progress })
  }
  return progress
}
