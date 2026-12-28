// Exportación científica. Los datos faltantes se escriben de forma explícita:
//   decision: 1 | 0 | NO (con reason) | PENDIENTE | AUSENTE | NO_ADMINISTRADA
//   puntajes no computables: NA (nunca 0)
import type { Adjudication, Case, Evaluation } from '../model.ts'
import { getCatalog, slotKey } from '../tgmd3/catalog.ts'
import { SCORING_VERSION } from '../tgmd3/scoring.ts'
import type { DecisionMap, SlotKey, TrialKey } from '../tgmd3/types.ts'
import { TRIAL_KEYS } from '../tgmd3/types.ts'
import { segmentsOf } from '../cases/selection.ts'
import { scoreCase } from '../cases/score.ts'

export const EXPORT_VERSION = 'diana-tgmd3-export.1'
export const NA = 'NA'

export type Cell = string | number
export type Row = Record<string, Cell>

/** Vista común de una evaluación o de una adjudicación. */
export interface ExportRecord {
  record_type: 'evaluation' | 'adjudication'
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
  case: Case
}

export function toIso(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) return (value as { toDate(): Date }).toDate().toISOString()
  return typeof value === 'string' && value ? value : NA
}

export const fromEvaluation = (e: Evaluation, c: Case): ExportRecord => ({
  record_type: 'evaluation', record_id: e.evaluation_id, rater_code: e.rater_code, revision: e.revision, status: e.status,
  scoring_version: e.scoring_version, guidance_version: e.guidance_version, decisions: e.decisions, evidence: e.evidence, notes: e.notes,
  based_on: [], created_at: toIso(e.created_at), updated_at: toIso(e.updated_at), submitted_at: toIso(e.submitted_at), case: c,
})

export const fromAdjudication = (a: Adjudication, c: Case): ExportRecord => ({
  record_type: 'adjudication', record_id: a.adjudication_id, rater_code: a.adjudicator_code, revision: 1, status: a.status,
  scoring_version: a.scoring_version, guidance_version: NA, decisions: a.final_decisions, evidence: {},
  notes: a.justifications as Record<string, string>, based_on: a.based_on,
  created_at: toIso(a.created_at), updated_at: toIso(a.updated_at), submitted_at: toIso(a.finalized_at), case: c,
})

const ordered = (records: readonly ExportRecord[]) =>
  [...records].sort((a, b) => (a.record_id < b.record_id ? -1 : a.record_id > b.record_id ? 1 : 0))

const identity = (r: ExportRecord): Row => ({
  campaign_id: r.case.campaign_id, video_id: r.case.video_id, case_version: r.case.version,
  record_type: r.record_type, record_id: r.record_id, evaluator_id: r.rater_code, evaluation_revision: r.revision, status: r.status,
})

const provenance = (r: ExportRecord): Row => ({
  case_status: r.case.status, based_on: r.based_on.join(' ') || NA,
  video_sha256: r.case.video_sha256, segmentation_sha256: r.case.csv_sha256,
  segmentation_contract: r.case.segmentation_contract, segmentation_revision: r.case.segmentation_revision,
  catalog_version: r.case.catalog_version, scoring_version: r.scoring_version, guidance_version: r.guidance_version,
  created_at: r.created_at, updated_at: r.updated_at, submitted_at: r.submitted_at, export_version: EXPORT_VERSION,
})

const score = (value: number | null): Cell => value ?? NA

export function criterionRows(records: readonly ExportRecord[]): Row[] {
  return ordered(records).flatMap((r) =>
    getCatalog(r.case.catalog_version).skills.flatMap((skill) => {
      const selection = r.case.selection[skill.id]
      const own = segmentsOf(r.case.segments, skill.id)
      return skill.criteria.flatMap((criterion) => TRIAL_KEYS.map((trial, t): Row => {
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
          selection_source: r.case.selection_source ?? NA, criterion_note: r.notes[slot] ?? '', ...provenance(r),
        }
      }))
    }))
}

export function skillRows(records: readonly ExportRecord[]): Row[] {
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
        selection_note: selection.note, skill_note: r.notes[skill.id] ?? '', ...provenance(r),
      }
    })
  })
}

export function participantRows(records: readonly ExportRecord[]): Row[] {
  return ordered(records).map((r) => {
    const s = scoreCase(r.case, r.decisions)
    return {
      ...identity(r), locomotor_score: score(s.subtests.locomotor.raw), locomotor_max: s.subtests.locomotor.max,
      ball_skills_score: score(s.subtests.ball_skills.raw), ball_skills_max: s.subtests.ball_skills.max,
      total_score: score(s.total.raw), total_max: s.total.max,
      administratively_complete: s.administratively_complete ? 1 : 0, computable: s.computable ? 1 : 0,
      pending_decisions: s.unscored_required, incomplete_skills: s.total.incomplete_skills.join(' ') || NA, ...provenance(r),
    }
  })
}

/** Una fila por casilla y par de evaluadores del mismo caso, para concordancia. */
export function pairRows(records: readonly ExportRecord[]): Row[] {
  const byCase = new Map<string, ExportRecord[]>()
  for (const r of ordered(records)) {
    if (r.record_type === 'evaluation' && r.status === 'submitted') byCase.set(r.case.case_id, [...(byCase.get(r.case.case_id) ?? []), r])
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

export function toJson(records: readonly ExportRecord[]): string {
  return JSON.stringify({
    export_version: EXPORT_VERSION, engine_version: SCORING_VERSION,
    records: ordered(records).map((r) => {
      const s = scoreCase(r.case, r.decisions)
      const c = r.case
      return {
        ...identity(r), ...provenance(r), based_on: r.based_on, fps: c.fps, video_size: c.video_size,
        segments: c.segments, selection: c.selection, selection_source: c.selection_source, required_slots: c.required_slots,
        decisions: r.decisions, evidence: r.evidence, notes: r.notes,
        scores: { skills: s.skills, subtests: s.subtests, total: s.total, computable: s.computable, administratively_complete: s.administratively_complete },
      }
    }),
  }, null, 2)
}
