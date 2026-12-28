import { serverTimestamp } from 'firebase/firestore'
import {
  adjudicationIdFor, UNKNOWN_LATERALITY, type Roster, assignmentIdFor, caseIdFor, evaluationIdFor, type Role, type SkillSelection,
  type Case, type Assignment, type Evaluation, type Campaign, type UserProfile, type Adjudication,
} from '../../src/domain/model.ts'
import { CATALOG_VERSION, SKILL_IDS, slotKeysFor } from '../../src/domain/tgmd3/catalog.ts'
import type { DecisionMap } from '../../src/domain/tgmd3/types.ts'

export const now = serverTimestamp()
const times = { created_at: now, updated_at: now }
export const roles: Record<string, Role> = {
  admin: 'admin', lead: 'supervisor', alice: 'rater', bob: 'rater', carol: 'rater',
  judge: 'adjudicator', second: 'adjudicator', off: 'admin',
}
export function profile(uid: string, role = roles[uid]): UserProfile {
  return {
    uid, email: uid + '@example.invalid', display_name: uid, code: uid.toUpperCase(),
    role, status: uid === 'off' ? 'disabled' : 'active', created_by: 'admin', audit_ref: 'seed', ...times
  }
}

export const campaign: Campaign = {
  campaign_id: 'C005', name: 'Synthetic', project: 'Demo', selection_mode: 'rater',
  catalog_version: CATALOG_VERSION, status: 'active', created_by: 'lead', ...times,
}
export const cid = caseIdFor(campaign.campaign_id, 'clip', 1)
export const cp = 'cases/' + cid
export const ap = (uid = 'alice') => 'assignments/' + assignmentIdFor(cid, uid)
export const eid = (uid = 'alice', rev = 1) => evaluationIdFor(cid, uid, rev)
export const ep = (uid = 'alice', rev = 1) => 'evaluations/' + eid(uid, rev)
export const rp = 'rosters/' + cid
export function roster(...uids: string[]): Roster {
  return {
    case_id: cid, campaign_id: 'C005', changed: uids.at(-1) ?? '',
    raters: Object.fromEntries(uids.map(u => [u, 1])), ...times,
  }
}
const aid = adjudicationIdFor(cid, [eid(), eid('bob')])
export const jp = 'adjudications/' + aid
const material = {
  campaign_id: campaign.campaign_id, video_id: 'clip', video_sha256: 'a'.repeat(64), csv_sha256: 'b'.repeat(64),
}
export const slots = slotKeysFor(SKILL_IDS)
export const decisions: DecisionMap = Object.fromEntries(slots.map(k => [k, '1']))
const selection = Object.fromEntries(SKILL_IDS.map((skill, i) => [skill, {
  status: 'administered', t1: String(2 * i), t2: String(2 * i + 1), discarded: {}, note: '',
} satisfies SkillSelection])) as Case['selection']

export function specimen(version = 1): Case {
  return {
    ...material, case_id: caseIdFor('C005', 'clip', version), version, status: 'active',
    superseded_by: null, video_size: 20000, segmentation_contract: 'demo', segmentation_revision: 's1', fps: 30,
    segments: SKILL_IDS.flatMap((skill, i) => [0, 1].map(j => ({
      id: String(2 * i + j), skill, repeat: j + 1, start: 2 * i + j, end: 2 * i + j + 1,
      proposal_id: skill, eligibility: 'eligible' as const, reason: '',
    }))),
    catalog_version: CATALOG_VERSION, selection, selection_state: 'confirmed', selection_source: 'auto',
    selected_by: null, selection_delegate: 'alice', required_slots: slots, started: false, laterality: UNKNOWN_LATERALITY,
    created_by: 'lead', audit_ref: null, ...times
  }
}

export function assignment(uid = 'alice'): Assignment {
  return {
    ...material, assignment_id: assignmentIdFor(cid, uid), case_id: cid,
    rater_uid: uid, rater_code: uid.toUpperCase(), revision: 1, status: 'assigned', decided: 0,
    required: slots.length, incident: '', reopen_reason: '', created_by: 'lead', audit_ref: null, ...times
  }
}

export function evaluation(uid = 'alice', revision = 1): Evaluation {
  return {
    ...material, evaluation_id: eid(uid, revision), case_id: cid, rater_uid: uid,
    rater_code: uid.toUpperCase(), revision, segmentation_revision: 's1', catalog_version: CATALOG_VERSION,
    guidance_version: '1', scoring_version: '1', decisions: {}, evidence: {}, notes: {},
    active_sec: 0, application_version: '2', status: 'draft', seq: 0, audit_ref: null, ...times
  }
}

export const adjudication: Adjudication = {
  adjudication_id: aid, case_id: cid, campaign_id: 'C005', video_id: 'clip',
  based_on: [eid(), eid('bob')], adjudicator_uid: 'judge', adjudicator_code: 'JUDGE',
  catalog_version: CATALOG_VERSION, scoring_version: '1', final_decisions: {}, justifications: {},
  material: null, application_version: '2', status: 'draft', seq: 0, audit_ref: null, ...times,
}
