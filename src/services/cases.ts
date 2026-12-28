import { serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import { assignmentIdFor, caseIdFor, type Assignment, type Campaign, type Case, type SelectionMap, type UserProfile } from '../domain/model.ts'
import { initialSelection, pendingSkills, requiredSlots, selectionErrors } from '../domain/cases/selection.ts'
import type { Segmentation } from '../domain/segmentation/index.ts'
import { audit, eq, getOne, list, ref } from './refs.ts'

export const getCase = (id: string) => getOne<Case>('cases', id)
export const listCases = async (campaignId: string) =>
  (await list<Case>('cases', eq('campaign_id', campaignId))).sort((a, b) => a.video_id.localeCompare(b.video_id, 'es', { numeric: true }) || a.version - b.version)

export interface CaseSource { segmentation: Segmentation; csvSha256: string; videoSha256: string; videoSize: number }

function caseDocument(actor: UserProfile, campaign: Campaign, source: CaseSource, version: number): Case {
  const { segmentation } = source
  const selection = initialSelection(segmentation.segments, campaign.catalog_version)
  const automatic = pendingSkills(selection).length === 0
  return {
    case_id: caseIdFor(campaign.campaign_id, segmentation.source_id, version),
    campaign_id: campaign.campaign_id, video_id: segmentation.source_id, version, status: 'active', superseded_by: null,
    video_sha256: source.videoSha256, video_size: source.videoSize, csv_sha256: source.csvSha256,
    segmentation_contract: segmentation.contract, segmentation_revision: segmentation.revision, fps: segmentation.fps,
    segments: segmentation.segments, catalog_version: campaign.catalog_version, selection,
    selection_state: automatic ? 'confirmed' : 'pending', selection_source: automatic ? 'auto' : null,
    selected_by: automatic ? actor.uid : null, selection_delegate: null,
    required_slots: requiredSlots(selection, campaign.catalog_version), started: false, created_by: actor.uid, audit_ref: null,
  }
}

const stamped = <T extends object>(data: T) => ({ ...data, created_at: serverTimestamp(), updated_at: serverTimestamp() })

export async function registerCase(actor: UserProfile, campaign: Campaign, source: CaseSource): Promise<void> {
  const data = caseDocument(actor, campaign, source, 1)
  await setDoc(ref('cases', data.case_id), stamped(data))
}

/** Confirma la pareja de intentos y ajusta el total de decisiones de las asignaciones sin empezar. */
export async function confirmSelection(actor: UserProfile, c: Case, selection: SelectionMap, assignments: readonly Assignment[]): Promise<void> {
  if (Object.keys(selectionErrors(selection, c.segments)).length > 0) throw new Error('La selección de intentos está incompleta.')
  const slots = requiredSlots(selection, c.catalog_version)
  const batch = writeBatch(db)
  const target = ref('cases', c.case_id)
  const audit_ref = audit(batch, actor, 'selection_confirmed', target, c.campaign_id)
  batch.update(target, {
    selection, required_slots: slots, selection_state: 'confirmed', selection_source: actor.role === 'rater' ? 'rater' : 'supervisor',
    selected_by: actor.uid, updated_at: serverTimestamp(), audit_ref,
  })
  for (const a of assignments) {
    if (a.status === 'assigned' && a.required !== slots.length) batch.update(ref('assignments', a.assignment_id), { required: slots.length, updated_at: serverTimestamp() })
  }
  await batch.commit()
}

export const setSelectionDelegate = (caseId: string, uid: string | null) =>
  updateDoc(ref('cases', caseId), { selection_delegate: uid, updated_at: serverTimestamp() })

/**
 * Crea la versión siguiente de un caso y conserva la anterior intacta. Las
 * asignaciones vigentes se repiten en la versión nueva, sin copiar decisiones.
 */
export async function supersedeCase(actor: UserProfile, campaign: Campaign, old: Case, source: CaseSource, assignments: readonly Assignment[], reason: string): Promise<string> {
  const next = caseDocument(actor, campaign, source, old.version + 1)
  const batch = writeBatch(db)
  const target = ref('cases', old.case_id)
  const audit_ref = audit(batch, actor, 'case_superseded', target, old.campaign_id, reason)
  batch.update(target, { status: 'superseded', superseded_by: next.case_id, updated_at: serverTimestamp(), audit_ref })
  batch.set(ref('cases', next.case_id), stamped(next))
  for (const a of assignments) if (a.status !== 'withdrawn') batch.set(ref('assignments', assignmentIdFor(next.case_id, a.rater_uid)), stamped(newAssignment(actor, next, a.rater_uid, a.rater_code)))
  await batch.commit()
  return next.case_id
}

export function newAssignment(actor: UserProfile, c: Case, uid: string, code: string): Assignment {
  return {
    assignment_id: assignmentIdFor(c.case_id, uid), case_id: c.case_id, campaign_id: c.campaign_id, video_id: c.video_id,
    rater_uid: uid, rater_code: code, video_sha256: c.video_sha256, csv_sha256: c.csv_sha256, revision: 1, status: 'assigned',
    decided: 0, required: c.required_slots.length, incident: '', reopen_reason: '', created_by: actor.uid, audit_ref: null,
  }
}
