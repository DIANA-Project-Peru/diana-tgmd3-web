import { SKILL_IDS } from '../../src/domain/tgmd3/catalog.ts'
import type { SkillId } from '../../src/domain/tgmd3/types.ts'
import { UNKNOWN_LATERALITY, assignmentIdFor, evaluationIdFor, type Assignment, type Case, type Evaluation } from '../../src/domain/model.ts'
import type { DecisionMap } from '../../src/domain/tgmd3/types.ts'
import { initialSelection, pendingSkills, requiredSlots } from '../../src/domain/cases/selection.ts'
import { readSegmentation } from '../../src/domain/segmentation/index.ts'

export const HEADER = 'source_id,action,repeat_index,start_sec,end_sec,segment_index,proposal_id,revision,tgmd_scoring,tgmd_scoring_reason,source_sha256,fps'
export const SHA = 'a'.repeat(64)

/** CSV sintético: `counts` repeticiones por habilidad (2 por omisión), 5 s cada 10 s. */
export function makeCsv(id = 'SYN_0001', counts: Partial<Record<SkillId, number>> = {}, sha = SHA) {
  const rows = [HEADER]
  let index = 0
  for (const skill of SKILL_IDS) {
    const n = counts[skill] ?? 2
    const [scoring, reason] = n === 2 ? ['eligible', ''] : n > 2 ? ['evaluator_choice', 'extra_attempts'] : ['not_eligible', 'single_attempt']
    for (let r = 1; r <= n; r += 1) {
      index += 1
      rows.push([id, skill, r, index * 10, index * 10 + 5, index, `p${index}`, 3, scoring, reason, sha, '59.94005994005994'].map((x) => `"${x}"`).join(','))
    }
  }
  return rows.join('\n') + '\n'
}

export function makeCase(counts: Partial<Record<SkillId, number>> = {}, overrides: Partial<Case> = {}): Case {
  const { segmentation } = readSegmentation(makeCsv('SYN_0001', counts), 'SYN_0001')
  const selection = initialSelection(segmentation!.segments)
  const auto = pendingSkills(selection).length === 0
  return {
    case_id: 'SYN__SYN_0001__v1', campaign_id: 'SYN', video_id: 'SYN_0001', version: 1, status: 'active', superseded_by: null,
    video_sha256: SHA, video_size: 1, csv_sha256: 'b'.repeat(64), segmentation_contract: 'diana-seg.1', segmentation_revision: '3', fps: 59.94,
    segments: segmentation!.segments, catalog_version: 'tgmd3-erf2019-es-prop.1', selection, selection_state: auto ? 'confirmed' : 'pending',
    selection_source: auto ? 'auto' : null, selected_by: null, selection_delegate: null, required_slots: requiredSlots(selection),
    laterality: UNKNOWN_LATERALITY, started: false, created_by: 'x', audit_ref: null, ...overrides,
  }
}

export const makeAssignment = (uid: string, over: Partial<Assignment> = {}, c = makeCase()): Assignment => ({
  assignment_id: assignmentIdFor(c.case_id, uid), case_id: c.case_id, campaign_id: c.campaign_id, video_id: c.video_id, rater_uid: uid, rater_code: uid,
  video_sha256: c.video_sha256, csv_sha256: c.csv_sha256, revision: 1, status: 'submitted', decided: 100, required: 100, incident: '', reopen_reason: '', created_by: 's', audit_ref: null, ...over,
})
export const makeEvaluation = (uid: string, decisions: DecisionMap, over: Partial<Evaluation> = {}, c = makeCase()): Evaluation => ({
  evaluation_id: evaluationIdFor(c.case_id, uid, over.revision ?? 1), case_id: c.case_id, campaign_id: c.campaign_id, video_id: c.video_id, rater_uid: uid, rater_code: uid, revision: 1,
  video_sha256: c.video_sha256, csv_sha256: c.csv_sha256, segmentation_revision: '3', catalog_version: c.catalog_version, guidance_version: 'g', scoring_version: 's',
  decisions, evidence: {}, notes: {}, status: 'submitted', seq: 1, active_sec: 600, application_version: 't', created_at: '2026-01-01T10:00:00.000Z', submitted_at: '2026-01-01T11:00:00.000Z', audit_ref: null, ...over,
})
