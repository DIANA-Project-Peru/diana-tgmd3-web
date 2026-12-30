import { serverTimestamp, writeBatch } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import type { Roster } from '../domain/model.ts'
import { eq, list, ref } from './refs.ts'

export const listRosters = (campaignId: string) => list<Roster>('rosters', eq('campaign_id', campaignId))
export const plannedMap = (rosters: readonly Roster[]) => new Map(rosters.map((r) => [r.case_id, r.planned]))

/** Define el diseño previsto (1 = individual, 2 o 3 = concordancia) de varios casos. */
export async function setPlanned(rosters: readonly Roster[], caseIds: readonly string[], planned: 1 | 2 | 3): Promise<number> {
  const targets = rosters.filter((r) => caseIds.includes(r.case_id) && r.planned !== planned)
  for (let i = 0; i < targets.length; i += 400) {
    const batch = writeBatch(db)
    for (const r of targets.slice(i, i + 400)) batch.update(ref('rosters', r.case_id), { planned, updated_at: serverTimestamp() })
    await batch.commit()
  }
  return targets.length
}
