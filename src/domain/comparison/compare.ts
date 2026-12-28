// Comparación entre evaluadores independientes y reglas de adjudicación.
import type { Decision, DecisionMap, SlotKey } from '../tgmd3/types.ts'
import { isBinary } from '../tgmd3/scoring.ts'

export interface SlotComparison {
  slot: SlotKey
  values: (Decision | null)[]
  /** Valores distintos; un motivo distinto de «no observable» también cuenta. */
  discrepant: boolean
}

export function compareDecisions(slots: readonly SlotKey[], evaluations: readonly DecisionMap[]): SlotComparison[] {
  return slots.map((slot) => {
    const values = evaluations.map((d) => d[slot] ?? null)
    return { slot, values, discrepant: new Set(values).size > 1 }
  })
}

/** Los acuerdos se proponen; las discrepancias quedan sin decidir. */
export function agreedDecisions(comparison: readonly SlotComparison[]): DecisionMap {
  const result: DecisionMap = {}
  for (const c of comparison) if (!c.discrepant && c.values[0]) result[c.slot] = c.values[0]
  return result
}

export function adjudicationErrors(comparison: readonly SlotComparison[], final: DecisionMap, justifications: Partial<Record<SlotKey, string>>) {
  const undecided = comparison.filter((c) => !final[c.slot]).map((c) => c.slot)
  const unjustified = comparison
    .filter((c) => final[c.slot] && (c.discrepant || final[c.slot] !== c.values[0]) && !justifications[c.slot]?.trim())
    .map((c) => c.slot)
  return { undecided, unjustified }
}

/** El video es imprescindible si hay discrepancias o si se cambia un acuerdo. */
export const materialRequired = (comparison: readonly SlotComparison[], final: DecisionMap) =>
  comparison.some((c) => c.discrepant || (final[c.slot] !== undefined && final[c.slot] !== c.values[0]))

export interface Agreement {
  /** Pares con decisión binaria de ambos evaluadores. */
  n: number
  /** Pares excluidos porque alguno no es 1/0. */
  excluded: number
  percent: number | null
  /** null si no hay pares o si la concordancia esperada es 1 (sin variación). */
  kappa: number | null
}

/** Acuerdo simple y kappa de Cohen sobre pares binarios. */
export function agreement(pairs: readonly (readonly [Decision | null, Decision | null])[]): Agreement {
  const binary = pairs.filter(([a, b]) => isBinary(a) && isBinary(b))
  const n = binary.length
  const excluded = pairs.length - n
  if (n === 0) return { n, excluded, percent: null, kappa: null }
  const equal = binary.filter(([a, b]) => a === b).length / n
  const pa = binary.filter(([a]) => a === '1').length / n
  const pb = binary.filter(([, b]) => b === '1').length / n
  const expected = pa * pb + (1 - pa) * (1 - pb)
  return { n, excluded, percent: equal, kappa: expected === 1 ? null : (equal - expected) / (1 - expected) }
}
