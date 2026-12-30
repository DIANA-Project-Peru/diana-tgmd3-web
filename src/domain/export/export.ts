// Exportación científica. Los datos faltantes se escriben de forma explícita:
//   decision: 1 | 0 | NO (con reason) | PENDIENTE | AUSENTE | NO_ADMINISTRADA
//   puntajes no computables: NA (nunca 0)
import type { Adjudication, Case, Evaluation, Review } from '../model.ts'
import { adjudicationStatus, evaluationStatus, expectedSources, reviewedDecisions, reviewMode, reviewStatus, type NotCurrentReason, type ReviewMode, type Snapshot } from '../results/currency.ts'
import type { RoundKind } from '../distribution/types.ts'
import { LATERALITY_VERSION, lateralityOf, referenceFor } from '../tgmd3/laterality.ts'
import { compareDecisions } from '../comparison/compare.ts'
import { getCatalog, slotKey } from '../tgmd3/catalog.ts'
import { SCORING_VERSION } from '../tgmd3/scoring.ts'
import type { DecisionMap, SlotKey, TrialKey } from '../tgmd3/types.ts'
import { TRIAL_KEYS } from '../tgmd3/types.ts'
import { segmentsOf } from '../cases/selection.ts'
import { scoreCase } from '../cases/score.ts'

// .3 añade revisiones individuales (record_type=review) y, al final de cada fila,
// study_id, round_kind, lot_id, review_mode y review_outcome. Las columnas de .2
// no cambian de nombre ni de significado.
export const EXPORT_VERSION = 'diana-tgmd3-export.3'
export const NA = 'NA'

export type Cell = string | number
export type Row = Record<string, Cell>

/** Igual para todos los archivos de una misma exportación. */
export interface ExportContext {
  exported_at: string
  /** Estudio al que pertenece la ronda exportada; por defecto, la propia ronda. */
  study_id?: string
  round_kind?: RoundKind
}

/** Vista común de una evaluación o de una revisión. */
export interface ExportRecord {
  record_type: 'evaluation' | 'adjudication' | 'review'
  record_id: string
  rater_code: string
  revision: number
  status: string
  scoring_version: string
  guidance_version: string
  decisions: DecisionMap
  evidence: Partial<Record<SlotKey, number>>
  notes: Record<string, string>
  based_on: string[]
  created_at: string
  updated_at: string
  submitted_at: string
  application_version: string
  active_sec: number | null
  /** null si es vigente; si no, por qué dejó de serlo. */
  not_current: NotCurrentReason | null
  case: Case
  /** Lote con el que se asignó la evaluación (NA si no consta). */
  lot_id?: string | null
  review_mode?: ReviewMode
  review_outcome?: string
}

export function toIso(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) return (value as { toDate(): Date }).toDate().toISOString()
  return typeof value === 'string' && value ? value : NA
}

export const fromEvaluation = (e: Evaluation, c: Case, not_current: NotCurrentReason | null): ExportRecord => ({
  record_type: 'evaluation', record_id: e.evaluation_id, rater_code: e.rater_code, revision: e.revision, status: e.status,
  scoring_version: e.scoring_version, guidance_version: e.guidance_version, decisions: e.decisions, evidence: e.evidence, notes: e.notes,
  based_on: [], created_at: toIso(e.created_at), updated_at: toIso(e.updated_at), submitted_at: toIso(e.submitted_at),
  application_version: e.application_version ?? NA, active_sec: e.active_sec ?? null, not_current, case: c,
})

export const fromAdjudication = (a: Adjudication, c: Case, not_current: NotCurrentReason | null): ExportRecord => ({
  record_type: 'adjudication', record_id: a.adjudication_id, rater_code: a.adjudicator_code, revision: 1, status: a.status,
  scoring_version: a.scoring_version, guidance_version: NA, decisions: a.final_decisions, evidence: {},
  notes: a.justifications as Record<string, string>, based_on: a.based_on,
  created_at: toIso(a.created_at), updated_at: toIso(a.updated_at), submitted_at: toIso(a.finalized_at),
  application_version: a.application_version ?? NA, active_sec: null, not_current, case: c,
})

/** La revisión individual conserva la evaluación original: exporta sus decisiones con los cambios justificados. */
export const fromReview = (r: Review, original: Evaluation, c: Case, not_current: NotCurrentReason | null): ExportRecord => ({
  record_type: 'review', record_id: r.review_id, rater_code: r.reviewer_code, revision: 1, status: r.status,
  scoring_version: r.scoring_version, guidance_version: NA, decisions: reviewedDecisions(original, r), evidence: {},
  notes: { ...(r.justifications as Record<string, string>), ...(r.comments ? { review: r.comments } : {}) }, based_on: [r.evaluation_id],
  created_at: toIso(r.created_at), updated_at: toIso(r.updated_at), submitted_at: toIso(r.finalized_at),
  application_version: r.application_version ?? NA, active_sec: null, not_current, case: c, review_outcome: r.outcome ?? NA, review_mode: 'individual',
})

/** Registros enviados o cerrados de un estudio, con su vigencia. */
export function recordsFrom(s: Snapshot): ExportRecord[] {
  const cases = new Map(s.cases.map((c) => [c.case_id, c]))
  const planned = s.planned ?? new Map<string, number | undefined>()
  const mode = (c: Case) => reviewMode(planned.get(c.case_id), expectedSources(c, s.assignments).ids.length)
  const evaluations = new Map(s.evaluations.map((e) => [e.evaluation_id, e]))
  return [
    ...s.evaluations.flatMap((e) => {
      const c = cases.get(e.case_id)
      const a = s.assignments.find((x) => x.case_id === e.case_id && x.rater_uid === e.rater_uid)
      return c && e.status === 'submitted' ? [{ ...fromEvaluation(e, c, evaluationStatus(e, c, a)), lot_id: a?.lot_id ?? null, review_mode: mode(c) }] : []
    }),
    ...s.adjudications.flatMap((a) => {
      const c = cases.get(a.case_id)
      return c && a.status === 'final' ? [{ ...fromAdjudication(a, c, adjudicationStatus(a, c, s.assignments)), review_mode: 'concordance' as const }] : []
    }),
    ...(s.reviews ?? []).flatMap((r) => {
      const c = cases.get(r.case_id)
      const original = evaluations.get(r.evaluation_id)
      return c && original && r.status === 'final' ? [fromReview(r, original, c, reviewStatus(r, c, s.assignments, planned.get(c.case_id)))] : []
    }),
  ]
}

export type Scope = 'current' | 'adjudicated' | 'historical'
/**
 * Los tres conjuntos son disjuntos y juntos contienen todos los registros.
 * `adjudicated` reúne lo revisado: adjudicaciones por concordancia y revisiones individuales.
 */
export const inScope = (scope: Scope) => (r: ExportRecord) =>
  scope === 'historical' ? r.not_current !== null : r.not_current === null && (scope === 'adjudicated') === (r.record_type !== 'evaluation')

const ordered = (records: readonly ExportRecord[]) =>
  [...records].sort((a, b) => (a.record_id < b.record_id ? -1 : a.record_id > b.record_id ? 1 : 0))

const identity = (r: ExportRecord): Row => ({
  campaign_id: r.case.campaign_id, video_id: r.case.video_id, case_version: r.case.version,
  record_type: r.record_type, record_id: r.record_id, evaluator_id: r.rater_code, evaluation_revision: r.revision, status: r.status,
  is_current: r.not_current === null ? 1 : 0, not_current_reason: r.not_current ?? NA,
})

const provenance = (r: ExportRecord, x: ExportContext): Row => ({
  case_status: r.case.status, based_on: r.based_on.join(' ') || NA,
  video_sha256: r.case.video_sha256, segmentation_sha256: r.case.csv_sha256,
  segmentation_contract: r.case.segmentation_contract, segmentation_revision: r.case.segmentation_revision,
  catalog_version: r.case.catalog_version, scoring_version: r.scoring_version, guidance_version: r.guidance_version,
  created_at: r.created_at, updated_at: r.updated_at, submitted_at: r.submitted_at,
  application_version: r.application_version, export_version: EXPORT_VERSION, exported_at: x.exported_at,
  study_id: x.study_id ?? r.case.campaign_id, round_kind: x.round_kind ?? 'definitive', lot_id: r.lot_id ?? NA,
  review_mode: r.review_mode ?? NA, review_outcome: r.review_outcome ?? NA,
})

const score = (value: number | null): Cell => value ?? NA

export function criterionRows(records: readonly ExportRecord[], x: ExportContext): Row[] {
  return ordered(records).flatMap((r) =>
    getCatalog(r.case.catalog_version).skills.flatMap((skill) => {
      const selection = r.case.selection[skill.id]
      const own = segmentsOf(r.case.segments, skill.id)
      return skill.criteria.flatMap((criterion) => TRIAL_KEYS.map((trial, t): Row => {
        const side = referenceFor(criterion.id, lateralityOf(r.case))
        const slot = slotKey(criterion.id, trial)
        const segment = own.find((s) => s.id === selection[trial])
        const value = r.decisions[slot]
        const [decision, reason] = selection.status === 'not_administered' ? ['NO_ADMINISTRADA', NA]
          : !segment ? ['AUSENTE', NA]
          : !value ? ['PENDIENTE', NA]
          : value.startsWith('NO:') ? ['NO', value.slice(3)] : [value, NA]
        return {
          ...identity(r), subtest: skill.subtest, action: skill.id, trial: t + 1, criterion_id: criterion.id, decision, reason,
          segment_index: segment?.id ?? NA, original_repeat: segment?.repeat ?? NA, proposal_id: segment?.proposal_id || NA,
          start_sec: segment?.start ?? NA, end_sec: segment?.end ?? NA, evidence_sec: r.evidence[slot] ?? NA,
          selection_source: r.case.selection_source ?? NA, criterion_note: r.notes[slot] ?? '',
          laterality_dependency: side.dependency, laterality_reference: side.value ?? NA, laterality_source: side.source ?? NA, laterality_status: side.status,
          laterality_version: LATERALITY_VERSION, ...provenance(r, x),
        }
      }))
    }))
}

export function skillRows(records: readonly ExportRecord[], x: ExportContext): Row[] {
  return ordered(records).flatMap((r) => {
    const result = scoreCase(r.case, r.decisions)
    return getCatalog(r.case.catalog_version).skills.map((skill): Row => {
      const selection = r.case.selection[skill.id]
      const s = result.skills.find((x) => x.skill === skill.id)!
      const trialScore = (trial: TrialKey) => {
        const values = skill.criteria.map((c) => r.decisions[slotKey(c.id, trial)])
        return selection.status === 'administered' && selection[trial] && values.every((v) => v === '1' || v === '0')
          ? values.filter((v) => v === '1').length : NA
      }
      const segment = (trial: TrialKey) => r.case.segments.find((x) => x.id === selection[trial])
      return {
        ...identity(r), subtest: skill.subtest, action: skill.id,
        trial_1_score: trialScore('t1'), trial_2_score: trialScore('t2'), raw_score: score(s.raw), max_score: s.max,
        skill_status: selection.status, missing_causes: [...new Set(s.missing.map((m) => m.cause))].join(' ') || NA,
        trial_1_segment: selection.t1 ?? NA, trial_2_segment: selection.t2 ?? NA,
        trial_1_repeat: segment('t1')?.repeat ?? NA, trial_2_repeat: segment('t2')?.repeat ?? NA,
        available_repeats: segmentsOf(r.case.segments, skill.id).length,
        discarded_segments: Object.entries(selection.discarded).sort().map(([id, role]) => `${id}:${role}`).join(' ') || NA,
        selection_note: selection.note, skill_note: r.notes[skill.id] ?? '', ...provenance(r, x),
      }
    })
  })
}

/** Del inicio al envío, con pausas y noches incluidas. */
function elapsed(r: ExportRecord): Cell {
  const seconds = (Date.parse(r.submitted_at) - Date.parse(r.created_at)) / 1000
  return Number.isFinite(seconds) ? Math.round(seconds) : NA
}

export function participantRows(records: readonly ExportRecord[], x: ExportContext): Row[] {
  return ordered(records).map((r) => {
    const s = scoreCase(r.case, r.decisions)
    const values = Object.values(r.decisions)
    const side = lateralityOf(r.case)
    return {
      ...identity(r), locomotor_score: score(s.subtests.locomotor.raw), locomotor_max: s.subtests.locomotor.max,
      ball_skills_score: score(s.subtests.ball_skills.raw), ball_skills_max: s.subtests.ball_skills.max,
      total_score: score(s.total.raw), total_max: s.total.max,
      administratively_complete: s.administratively_complete ? 1 : 0, computable: s.computable ? 1 : 0,
      pending_decisions: s.unscored_required, incomplete_skills: s.total.incomplete_skills.join(' ') || NA,
      decisions_1: values.filter((v) => v === '1').length, decisions_0: values.filter((v) => v === '0').length,
      decisions_not_observable: values.filter((v) => v?.startsWith('NO:')).length,
      elapsed_sec: elapsed(r), active_sec: r.active_sec === null ? NA : Math.round(r.active_sec),
      preferred_hand: side.hand, preferred_foot: side.foot, preferred_direction: side.direction, ...provenance(r, x),
    }
  })
}

/** Una fila por casilla y par de evaluadores, solo vigentes, del mismo caso, para concordancia. */
export function pairRows(records: readonly ExportRecord[]): Row[] {
  const byCase = new Map<string, ExportRecord[]>()
  for (const r of ordered(records)) {
    if (r.record_type === 'evaluation' && r.not_current === null) byCase.set(r.case.case_id, [...(byCase.get(r.case.case_id) ?? []), r])
  }
  const rows: Row[] = []
  for (const group of byCase.values()) {
    for (let i = 0; i < group.length; i += 1) for (let j = i + 1; j < group.length; j += 1) {
      const [a, b] = [group[i], group[j]]
      for (const slot of a.case.required_slots) {
        const [, skill, n, trial] = /^(.+)__c(\d+)__t([12])$/.exec(slot)!
        rows.push({
          campaign_id: a.case.campaign_id, video_id: a.case.video_id, case_version: a.case.version, action: skill, criterion_id: `${skill}__c${n}`,
          trial: Number(trial), evaluator_a: a.rater_code, evaluator_b: b.rater_code,
          decision_a: a.decisions[slot] ?? 'PENDIENTE', decision_b: b.decisions[slot] ?? 'PENDIENTE',
          agree: a.decisions[slot] === b.decisions[slot] ? 1 : 0, record_a: a.record_id, record_b: b.record_id,
        })
      }
    }
  }
  return rows
}

/** Una fila por asignación, también las que no se han enviado. */
export function assignmentRows(s: Pick<Snapshot, 'cases' | 'assignments'>, x: ExportContext): Row[] {
  const cases = new Map(s.cases.map((c) => [c.case_id, c]))
  return [...s.assignments].sort((a, b) => (a.assignment_id < b.assignment_id ? -1 : 1)).map((a): Row => ({
    campaign_id: a.campaign_id, video_id: a.video_id, case_version: cases.get(a.case_id)?.version ?? NA, case_status: cases.get(a.case_id)?.status ?? NA,
    evaluator_id: a.rater_code, assignment_status: a.status, evaluation_revision: a.revision, decided: a.decided, required: a.required,
    incident: a.incident, reopen_reason: a.reopen_reason, assigned_at: toIso(a.created_at), updated_at: toIso(a.updated_at), exported_at: x.exported_at,
  }))
}

export interface ManifestFile { name: string; rows: number | null; sha256: string }

export function manifest(s: Snapshot, x: ExportContext, campaignId: string, applicationVersion: string, files: ManifestFile[]) {
  const records = recordsFrom(s)
  const active = s.cases.filter((c) => c.status === 'active')
  const plans = active.map((c) => ({ c, ...expectedSources(c, s.assignments) }))
  const current = records.filter(inScope('current'))
  const adjudicated = records.filter(inScope('adjudicated'))
  const discrepant = plans.filter((p) => {
    const own = current.filter((r) => r.case.case_id === p.c.case_id)
    return p.complete && own.length > 1 && compareDecisions(p.c.required_slots, own.map((r) => r.decisions)).some((k) => k.discrepant)
  })
  const unadjudicated = discrepant.filter((p) => !adjudicated.some((r) => r.case.case_id === p.c.case_id))
  const individual = plans.filter((p) => s.planned?.get(p.c.case_id) === 1 && p.complete && p.ids.length === 1)
  const unreviewed = individual.filter((p) => !adjudicated.some((r) => r.record_type === 'review' && r.case.case_id === p.c.case_id))
  const outdated = records.filter((r) => r.record_type === 'adjudication' && r.not_current === 'sources_changed')
  const list = (cases: { c: Case }[]) => cases.map((p) => p.c.video_id).sort().join(', ')
  const notes: string[] = []
  const incomplete = plans.filter((p) => !p.complete)
  if (incomplete.length > 0) notes.push(`Participantes sin todas sus evaluaciones enviadas: ${list(incomplete)}.`)
  if (unadjudicated.length > 0) notes.push(`Participantes con discrepancias sin revisión vigente: ${list(unadjudicated)}.`)
  if (unreviewed.length > 0) notes.push(`Evaluaciones individuales sin revisión cerrada: ${list(unreviewed)}. Una revisión individual no es concordancia entre evaluadores.`)
  if (outdated.length > 0) notes.push(`Revisiones que dejaron de ser vigentes porque cambiaron sus evaluaciones: ${outdated.length}.`)
  const unresolved = active.filter((c) => { const l = lateralityOf(c); return [l.hand, l.foot, l.direction].some((v) => v !== 'right' && v !== 'left') })
  if (unresolved.length > 0) notes.push(`Participantes con alguna referencia de lateralidad sin resolver: ${unresolved.length}. Sus criterios dependientes llevan laterality_status=unresolved.`)
  return {
    export_version: EXPORT_VERSION, application_version: applicationVersion, engine_version: SCORING_VERSION, laterality_version: LATERALITY_VERSION,
    campaign_id: campaignId, study_id: x.study_id ?? campaignId, round_kind: x.round_kind ?? 'definitive', exported_at: x.exported_at,
    counts: {
      participants: active.length, evaluators: new Set(plans.flatMap((p) => p.assignments.map((a) => a.rater_uid))).size,
      expected_evaluations: plans.reduce((n, p) => n + p.ids.length, 0), current_evaluations: current.length,
      current_adjudications: adjudicated.filter((r) => r.record_type === 'adjudication').length,
      current_reviews: adjudicated.filter((r) => r.record_type === 'review').length, individual_cases: individual.length,
      historical_records: records.filter(inScope('historical')).length,
      incomplete_participants: incomplete.length, participants_with_discrepancies: discrepant.length, incidents: s.assignments.filter((a) => a.incident !== '').length,
    },
    consistency_notes: notes, files,
  }
}

function csvCell(value: Cell): string {
  // Evita que un texto libre se interprete como fórmula en Excel.
  const text = typeof value === 'string' ? value.replace(/^(\s*[=+\-@])/, "'$1") : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** CSV UTF-8 con BOM (Excel respeta las tildes) y fin de línea CRLF. */
export function toCsv(rows: readonly Row[]): string {
  if (rows.length === 0) return ''
  const header = Object.keys(rows[0])
  return '\uFEFF' + [header.join(','), ...rows.map((r) => header.map((h) => csvCell(r[h])).join(','))].join('\r\n') + '\r\n'
}

export function toJson(records: readonly ExportRecord[], x: ExportContext): string {
  return JSON.stringify({
    export_version: EXPORT_VERSION, engine_version: SCORING_VERSION, exported_at: x.exported_at,
    records: ordered(records).map((r) => {
      const s = scoreCase(r.case, r.decisions)
      const c = r.case
      return {
        ...identity(r), ...provenance(r, x), based_on: r.based_on, fps: c.fps, video_size: c.video_size,
        segments: c.segments, selection: c.selection, selection_source: c.selection_source, required_slots: c.required_slots, laterality: lateralityOf(c), active_sec: r.active_sec,
        decisions: r.decisions, evidence: r.evidence, notes: r.notes,
        scores: { skills: s.skills, subtests: s.subtests, total: s.total, computable: s.computable, administratively_complete: s.administratively_complete },
      }
    }),
  }, null, 2)
}
