// TGMD-3 scientific domain types, reused from the v3 annotator (tgmd-mvp).
// Independent from React, Firebase and the segmentation source.
// Firestore map keys must not contain '.', so IDs use '__' separators.

export type SkillId =
  | 'run' | 'gallop' | 'hop' | 'skip' | 'horizontal_jump' | 'slide'
  | 'strike_two_hands' | 'strike_one_hand' | 'dribble_one_hand' | 'catch_two_hands'
  | 'kick' | 'overhand_throw' | 'underhand_throw'

export type Subtest = 'locomotor' | 'ball_skills'

/** `<skill>__c<n>`, e.g. `hop__c2`. Stable across catalog versions. */
export type CriterionId = `${SkillId}__c${number}`

export type TrialKey = 't1' | 't2'

export const TRIAL_KEYS: readonly TrialKey[] = ['t1', 't2']

/** `<criterion>__t1|t2`, e.g. `hop__c2__t1`. One binary decision per slot. */
export type SlotKey = `${CriterionId}__${TrialKey}`

export type SkillAdministration = 'administered' | 'not_administered'

// ---------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------

export type NotObservableReason = 'out_of_frame' | 'occluded' | 'video_quality' | 'segment_truncated' | 'other'

export const NOT_OBSERVABLE_REASONS: readonly NotObservableReason[] = [
  'out_of_frame',
  'occluded',
  'video_quality',
  'segment_truncated',
  'other',
]

/**
 * Stored value of one slot. The reason is embedded in the "not observable"
 * value so Firestore rules can guarantee (via `values().hasOnly`) that every
 * not-observable decision carries a reason. A missing key means "unscored".
 */
export type Decision = '1' | '0' | `NO:${NotObservableReason}`

export const ALLOWED_DECISIONS: readonly Decision[] = ['1', '0', ...NOT_OBSERVABLE_REASONS.map((r) => `NO:${r}` as const)]

export type DecisionMap = Partial<Record<SlotKey, Decision>>

/** Why a skill/subtest/total raw score is not computable. */
export type MissingCause =
  | 'unscored'
  | 'not_observable'
  | 'attempt_missing'
  | 'skill_not_administered'

export interface MissingEntry {
  criterion_id: CriterionId | null
  trial: TrialKey | null
  cause: MissingCause
}

export interface MissingTrial {
  skill: SkillId
  trial: TrialKey
}
