// Pure TGMD-3 raw-score engine (Level A raw scores only; no normative conversion).
//
// ERF Section 5: each criterion is scored 1/0 per trial; criterion = T1 + T2;
// skill = sum of its criteria; subtest = sum of its skills; total = sum of subtests.
//
// Missing data is never zero: a criterion total exists only when both trials
// hold a binary decision. Any unscored slot, "not observable" decision,
// missing trial or non-administered skill makes the skill raw score null, and
// therefore the subtest and total too. Complete skills keep their scores.
// No imputation, no proration.

import { getCatalog, SUBTESTS, slotKey } from './catalog.ts'
import type {
  CriterionId,
  Decision,
  DecisionMap,
  MissingEntry,
  MissingTrial,
  SkillAdministration,
  SkillId,
  Subtest,
  TrialKey,
} from './types.ts'
import { ALLOWED_DECISIONS, TRIAL_KEYS } from './types.ts'

export const SCORING_VERSION = 'tgmd3-raw.1'

export interface ScoringInput {
  catalog_version: string
  skill_status: Partial<Record<SkillId, SkillAdministration>>
  missing_trials: readonly MissingTrial[]
  decisions: DecisionMap
}

export interface CriterionResult {
  criterion_id: CriterionId
  skill: SkillId
  t1: Decision | null
  t2: Decision | null
  total: number | null
}

export interface SkillResult {
  skill: SkillId
  subtest: Subtest
  raw: number | null
  max: number
  missing: MissingEntry[]
}

export interface AggregateResult {
  raw: number | null
  max: number
  /** Skills whose raw score is null. */
  incomplete_skills: SkillId[]
}

export interface ScoreResult {
  scoring_version: string
  catalog_version: string
  criteria: CriterionResult[]
  skills: SkillResult[]
  subtests: Record<Subtest, AggregateResult>
  total: AggregateResult
  /** Every required slot holds a decision (1, 0 or not observable). Administrative completeness only. */
  administratively_complete: boolean
  /** Required slots without any decision. */
  unscored_required: number
  /** The total raw score is a number. Scientific computability, distinct from administrative completeness. */
  computable: boolean
}

export function isBinary(decision: Decision | undefined | null): decision is '1' | '0' {
  return decision === '1' || decision === '0'
}

export function isNotObservable(decision: Decision | undefined | null) {
  return typeof decision === 'string' && decision.startsWith('NO:')
}

export function isValidDecision(value: unknown): value is Decision {
  return typeof value === 'string' && (ALLOWED_DECISIONS as readonly string[]).includes(value)
}

function trialMissing(missingTrials: readonly MissingTrial[], skill: SkillId, trial: TrialKey) {
  return missingTrials.some((m) => m.skill === skill && m.trial === trial)
}

export function scoreEvaluation(input: ScoringInput): ScoreResult {
  const catalog = getCatalog(input.catalog_version)
  const criteria: CriterionResult[] = []
  const skills: SkillResult[] = []
  let unscoredRequired = 0

  for (const skill of catalog.skills) {
    const max = skill.criteria.length * TRIAL_KEYS.length
    const administered = input.skill_status[skill.id] === 'administered'
    const missing: MissingEntry[] = []

    if (!administered) {
      missing.push({ criterion_id: null, trial: null, cause: 'skill_not_administered' })
    } else {
      for (const trial of TRIAL_KEYS) {
        if (trialMissing(input.missing_trials, skill.id, trial)) {
          missing.push({ criterion_id: null, trial, cause: 'attempt_missing' })
        }
      }
    }

    let sum = 0
    for (const criterion of skill.criteria) {
      const values: Record<TrialKey, Decision | null> = { t1: null, t2: null }
      for (const trial of TRIAL_KEYS) {
        const value = input.decisions[slotKey(criterion.id, trial)]
        values[trial] = isValidDecision(value) ? value : null
        const required = administered && !trialMissing(input.missing_trials, skill.id, trial)
        if (!required) continue
        if (values[trial] === null) {
          unscoredRequired += 1
          missing.push({ criterion_id: criterion.id, trial, cause: 'unscored' })
        } else if (isNotObservable(values[trial])) {
          missing.push({ criterion_id: criterion.id, trial, cause: 'not_observable' })
        }
      }
      const total =
        administered && isBinary(values.t1) && isBinary(values.t2) ? Number(values.t1) + Number(values.t2) : null
      if (total !== null) sum += total
      criteria.push({ criterion_id: criterion.id, skill: skill.id, t1: values.t1, t2: values.t2, total })
    }

    skills.push({ skill: skill.id, subtest: skill.subtest, raw: missing.length === 0 ? sum : null, max, missing })
  }

  const aggregate = (subset: SkillResult[]): AggregateResult => {
    const incomplete = subset.filter((s) => s.raw === null).map((s) => s.skill)
    return {
      raw: incomplete.length === 0 ? subset.reduce((acc, s) => acc + (s.raw ?? 0), 0) : null,
      max: subset.reduce((acc, s) => acc + s.max, 0),
      incomplete_skills: incomplete,
    }
  }

  const subtests = Object.fromEntries(
    SUBTESTS.map((subtest) => [subtest, aggregate(skills.filter((s) => s.subtest === subtest))]),
  ) as Record<Subtest, AggregateResult>
  const total = aggregate(skills)

  return {
    scoring_version: SCORING_VERSION,
    catalog_version: catalog.version,
    criteria,
    skills,
    subtests,
    total,
    administratively_complete: unscoredRequired === 0,
    unscored_required: unscoredRequired,
    computable: total.raw !== null,
  }
}
