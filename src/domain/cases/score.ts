import type { Case } from '../model.ts'
import type { DecisionMap } from '../tgmd3/types.ts'
import { scoreEvaluation } from '../tgmd3/scoring.ts'
import { missingTrials, skillStatus } from './selection.ts'

export const scoreCase = (c: Pick<Case, 'catalog_version' | 'selection'>, decisions: DecisionMap) =>
  scoreEvaluation({
    catalog_version: c.catalog_version,
    skill_status: skillStatus(c.selection),
    missing_trials: missingTrials(c.selection),
    decisions,
  })
