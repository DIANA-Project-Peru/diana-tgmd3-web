import { deleteField, FieldPath, serverTimestamp, updateDoc, writeBatch, type WriteBatch } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import type { Assignment, Campaign, Case, UserProfile } from '../domain/model.ts'
import { audit, eq, getOne, list, ref } from './refs.ts'
import { newAssignment } from './cases.ts'

export const getAssignment = (id: string) => getOne<Assignment>('assignments', id)
const byVideo = (a: Assignment, b: Assignment) => a.video_id.localeCompare(b.video_id, 'es', { numeric: true })
export const listMyAssignments = async (uid: string) => (await list<Assignment>('assignments', eq('rater_uid', uid))).sort(byVideo)
export const listCampaignAssignments = async (campaignId: string) => (await list<Assignment>('assignments', eq('campaign_id', campaignId))).sort(byVideo)

/** Mantiene el plantel del caso en el mismo lote que la asignación; las reglas exigen que coincidan. */
const setRoster = (batch: WriteBatch, caseId: string, uid: string, revision: number | null) =>
  batch.update(ref('rosters', caseId), new FieldPath('raters', uid), revision ?? deleteField(), 'changed', uid, 'updated_at', serverTimestamp())

/** Asigna un evaluador a varios casos. En estudios `rater`, el primero recibe la elección de intentos. */
export async function assignRater(actor: UserProfile, campaign: Campaign, cases: readonly Case[], rater: UserProfile): Promise<void> {
  for (const c of cases) {
    const batch = writeBatch(db)
    batch.set(ref('assignments', newAssignment(actor, c, rater.uid, rater.code).assignment_id), {
      ...newAssignment(actor, c, rater.uid, rater.code), created_at: serverTimestamp(), updated_at: serverTimestamp(),
    })
    setRoster(batch, c.case_id, rater.uid, 1)
    if (campaign.selection_mode === 'rater' && c.selection_state === 'pending' && !c.selection_delegate) {
      batch.update(ref('cases', c.case_id), { selection_delegate: rater.uid, updated_at: serverTimestamp() })
    }
    await batch.commit()
  }
}

export async function reopenAssignment(actor: UserProfile, a: Assignment, reason: string): Promise<void> {
  const batch = writeBatch(db)
  const target = ref('assignments', a.assignment_id)
  const audit_ref = audit(batch, actor, 'assignment_reopened', target, a.campaign_id, reason)
  batch.update(target, { status: 'reopened', revision: a.revision + 1, reopen_reason: reason, updated_at: serverTimestamp(), audit_ref })
  setRoster(batch, a.case_id, a.rater_uid, a.revision + 1)
  await batch.commit()
}

export async function withdrawAssignment(actor: UserProfile, a: Assignment, reason: string): Promise<void> {
  const batch = writeBatch(db)
  const target = ref('assignments', a.assignment_id)
  const audit_ref = audit(batch, actor, 'assignment_withdrawn', target, a.campaign_id, reason)
  batch.update(target, { status: 'withdrawn', updated_at: serverTimestamp(), audit_ref })
  setRoster(batch, a.case_id, a.rater_uid, null)
  await batch.commit()
}

export const reportIncident = (id: string, incident: string) =>
  updateDoc(ref('assignments', id), { incident, updated_at: serverTimestamp() })
