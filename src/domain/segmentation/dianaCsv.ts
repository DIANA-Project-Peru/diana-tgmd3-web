// Contrato `diana-seg.1`: CSV por video del sistema de segmentación ArUco.
// Obligatorias: source_id, action, repeat_index, start_sec, end_sec,
// segment_index, revision. El resto es opcional; las columnas desconocidas se
// ignoran para admitir ampliaciones compatibles.

import { SKILL_IDS, skillById } from '../tgmd3/catalog.ts'
import type { SkillId } from '../tgmd3/types.ts'
import type { CaseSegment, Eligibility } from '../model.ts'
import type { SegmentationAdapter, SegmentationIssue } from './types.ts'

export const DIANA_CONTRACT = 'diana-seg.1'
export const REQUIRED_COLUMNS = ['source_id', 'action', 'repeat_index', 'start_sec', 'end_sec', 'segment_index', 'revision'] as const

/** Solape máximo atribuible al redondeo de un fotograma. */
export const OVERLAP_TOLERANCE_SEC = 0.05
export const SHORT_SEGMENT_SEC = 0.5

const ELIGIBILITY: readonly Eligibility[] = ['eligible', 'evaluator_choice', 'not_eligible']
const positiveInt = (x: string) => /^[1-9]\d{0,5}$/.test(x)
const decimal = (x: string) => /^\d+(\.\d+)?$/.test(x)

/** Solo normaliza la escritura (mayúsculas, espacios, guiones); no interpreta sinónimos. */
export function normalizeAction(value: string): SkillId | null {
  const id = value.trim().toLowerCase().replace(/[\s-]+/g, '_')
  return (SKILL_IDS as readonly string[]).includes(id) ? (id as SkillId) : null
}

export const dianaCsvAdapter: SegmentationAdapter = {
  contract: DIANA_CONTRACT,
  matches: (header) => REQUIRED_COLUMNS.every((c) => header.includes(c)),
  parse(rows, sourceId) {
    const issues: SegmentationIssue[] = []
    const error = (code: SegmentationIssue['code'], message: string, row?: number) => issues.push({ code, severity: 'error', message, row })
    const warning = (code: SegmentationIssue['code'], message: string, row?: number) => issues.push({ code, severity: 'warning', message, row })
    if (rows.length === 0) {
      error('empty', 'El CSV no contiene segmentos.')
      return { segmentation: null, issues }
    }

    const segments: CaseSegment[] = []
    const seenRows = new Set<string>()
    const seenIndex = new Set<string>()
    const seenRepeat = new Set<string>()
    const distinct = { revision: new Set<string>(), sha: new Set<string>(), fps: new Set<string>() }

    rows.forEach((r, i) => {
      const line = i + 2
      const signature = JSON.stringify(r)
      if (seenRows.has(signature)) return void error('row_duplicated', `Fila ${line} repetida.`, line)
      seenRows.add(signature)

      if (r.source_id !== sourceId) error('source_mismatch', `Fila ${line}: el identificador «${r.source_id}» no corresponde al archivo «${sourceId}».`, line)
      const skill = normalizeAction(r.action)
      if (!skill) error('action_unknown', `Fila ${line}: acción desconocida «${r.action}».`, line)
      if (!positiveInt(r.segment_index)) error('segment_index_invalid', `Fila ${line}: segment_index inválido.`, line)
      else if (seenIndex.has(r.segment_index)) error('segment_index_duplicated', `Fila ${line}: segment_index ${r.segment_index} repetido.`, line)
      seenIndex.add(r.segment_index)
      if (!positiveInt(r.repeat_index)) error('repeat_duplicated', `Fila ${line}: número de repetición inválido.`, line)
      else if (skill && seenRepeat.has(`${skill}/${r.repeat_index}`)) error('repeat_duplicated', `Fila ${line}: repetición ${r.repeat_index} duplicada en ${skillById(skill).name_es}.`, line)
      seenRepeat.add(`${skill}/${r.repeat_index}`)

      const validInterval = decimal(r.start_sec) && decimal(r.end_sec) && Number(r.end_sec) > Number(r.start_sec)
      if (!validInterval) error('interval_invalid', `Fila ${line}: intervalo inválido (${r.start_sec} – ${r.end_sec}).`, line)
      else if (Number(r.end_sec) - Number(r.start_sec) < SHORT_SEGMENT_SEC) warning('interval_short', `Fila ${line}: segmento muy corto; revise si está truncado.`, line)

      const eligibility = (r.tgmd_scoring || 'eligible') as Eligibility
      if (!ELIGIBILITY.includes(eligibility)) error('eligibility_unknown', `Fila ${line}: tgmd_scoring desconocido «${r.tgmd_scoring}».`, line)

      distinct.revision.add(r.revision)
      distinct.sha.add((r.source_sha256 ?? '').toLowerCase())
      distinct.fps.add(r.fps ?? '')
      if (skill && validInterval) {
        segments.push({
          id: r.segment_index, skill, repeat: Number(r.repeat_index), start: Number(r.start_sec), end: Number(r.end_sec),
          proposal_id: r.proposal_id ?? '', eligibility, reason: r.tgmd_scoring_reason ?? '',
        })
      }
    })

    const [revision] = distinct.revision
    if (distinct.revision.size > 1 || !revision) error('revision_inconsistent', 'El CSV mezcla revisiones temporales o no indica la revisión.')
    const [sha] = distinct.sha
    if (distinct.sha.size > 1) error('hash_inconsistent', 'El CSV declara más de una huella de video.')
    else if (sha === '') warning('hash_absent', 'El CSV no declara la huella del video; se comparará con la registrada en el caso.')
    else if (!/^[0-9a-f]{64}$/.test(sha)) error('hash_invalid', 'La huella SHA-256 del CSV no es válida.')
    const [fps] = distinct.fps
    if (distinct.fps.size > 1) error('fps_inconsistent', 'El CSV declara más de una frecuencia de fotogramas.')
    else if (fps === '') warning('fps_absent', 'El CSV no declara fps; el paso por fotograma usará 30 fps.')
    else if (!decimal(fps) || Number(fps) <= 0 || Number(fps) > 1000) error('fps_invalid', 'La frecuencia de fotogramas no es válida.')

    segments.sort((a, b) => a.start - b.start || a.end - b.end)
    for (let i = 0; i < segments.length; i += 1) {
      for (let j = i + 1; j < segments.length && segments[j].start < segments[i].end - OVERLAP_TOLERANCE_SEC; j += 1) {
        const [a, b] = [segments[i], segments[j]]
        if (a.skill === b.skill) error('overlap', `Los segmentos ${a.id} y ${b.id} de ${skillById(a.skill).name_es} se solapan.`)
        else warning('overlap_other_skill', `Los segmentos ${a.id} (${skillById(a.skill).name_es}) y ${b.id} (${skillById(b.skill).name_es}) se solapan.`)
      }
    }

    for (const id of SKILL_IDS) {
      const own = segments.filter((s) => s.skill === id)
      const name = skillById(id).name_es
      if (own.length === 0) warning('skill_absent', `${name}: sin segmentos. Un administrador debe indicar si no se administró o si falta segmentar.`)
      else {
        if (own.length < 2) warning('attempts_missing', `${name}: solo hay un segmento.`)
        if (own.length > 2) warning('attempts_extra', `${name}: ${own.length} repeticiones; hay que elegir dos.`)
        const byTime = own.map((s) => s.repeat)
        if (byTime.some((n, i) => n !== i + 1)) warning('repeat_gap', `${name}: la numeración de repeticiones no es consecutiva en el tiempo.`)
      }
    }

    if (issues.some((i) => i.severity === 'error')) return { segmentation: null, issues }
    return {
      segmentation: { contract: DIANA_CONTRACT, source_id: sourceId, revision, video_sha256: sha || null, fps: fps ? Number(fps) : null, segments },
      issues,
    }
  },
}
