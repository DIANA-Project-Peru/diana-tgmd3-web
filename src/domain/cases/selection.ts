// Selección de los dos intentos puntuables. Una repetición del CSV no equivale
// a un intento puntuable: solo es automática cuando hay exactamente dos
// segmentos `eligible`. En cualquier otro caso decide una persona.

import { getCatalog, slotKeysFor } from '../tgmd3/catalog.ts'
import type { MissingTrial, SkillAdministration, SkillId, SlotKey } from '../tgmd3/types.ts'
import { TRIAL_KEYS } from '../tgmd3/types.ts'
import type { CaseSegment, SelectionMap, SkillSelection } from '../model.ts'

export const segmentsOf = (segments: readonly CaseSegment[], skill: SkillId) =>
  segments.filter((s) => s.skill === skill).sort((a, b) => a.start - b.start)

function initialSkill(own: readonly CaseSegment[]): SkillSelection {
  const automatic = own.length === 2 && own.every((s) => s.eligibility === 'eligible')
  return automatic
    ? { status: 'administered', t1: own[0].id, t2: own[1].id, discarded: {}, note: '' }
    : { status: 'pending', t1: null, t2: null, discarded: {}, note: '' }
}

export function initialSelection(segments: readonly CaseSegment[], catalogVersion?: string): SelectionMap {
  return Object.fromEntries(getCatalog(catalogVersion).skills.map((s) => [s.id, initialSkill(segmentsOf(segments, s.id))])) as SelectionMap
}

export const pendingSkills = (selection: SelectionMap): SkillId[] =>
  (Object.keys(selection) as SkillId[]).filter((id) => selection[id].status === 'pending')

/** Habilidades cuya pareja no es automática, estén o no resueltas. */
export const decisionsNeeded = (segments: readonly CaseSegment[], catalogVersion?: string): SkillId[] => pendingSkills(initialSelection(segments, catalogVersion))

/** Problemas que impiden confirmar la selección de una habilidad. */
export function skillSelectionErrors(value: SkillSelection, own: readonly CaseSegment[]): string[] {
  const errors: string[] = []
  const byId = new Map(own.map((s) => [s.id, s]))
  if (value.status === 'pending') return ['Falta decidir los intentos.']
  if (value.status === 'not_administered') {
    if (value.t1 || value.t2) errors.push('Una habilidad no administrada no puede tener intentos.')
    if (own.length > 0 && !value.note.trim()) errors.push('Hay segmentos: explique por qué se considera no administrada.')
    return errors
  }
  for (const id of [value.t1, value.t2]) {
    if (id === null) continue
    const segment = byId.get(id)
    if (!segment) errors.push('El intento elegido no existe en esta segmentación.')
    else if (segment.eligibility === 'not_eligible') errors.push('El segmento no es elegible para TGMD-3.')
  }
  if (value.t1 && value.t1 === value.t2) errors.push('Los dos intentos deben ser distintos.')
  const [a, b] = [value.t1 && byId.get(value.t1), value.t2 && byId.get(value.t2)]
  if (a && b && a.start > b.start) errors.push('El intento 1 debe ser anterior al intento 2.')
  if ((!value.t1 || !value.t2) && !value.note.trim()) errors.push('Falta un intento: indique el motivo.')
  for (const s of own) {
    if (s.id !== value.t1 && s.id !== value.t2 && !value.discarded[s.id]) errors.push(`Indique el papel de la repetición ${s.repeat}, que no se puntúa.`)
  }
  return errors
}

export function selectionErrors(selection: SelectionMap, segments: readonly CaseSegment[]) {
  const result: Partial<Record<SkillId, string[]>> = {}
  for (const id of Object.keys(selection) as SkillId[]) {
    const errors = skillSelectionErrors(selection[id], segmentsOf(segments, id))
    if (errors.length > 0) result[id] = errors
  }
  return result
}

export const missingTrials = (selection: SelectionMap): MissingTrial[] =>
  (Object.keys(selection) as SkillId[]).flatMap((skill) =>
    selection[skill].status === 'not_administered' ? [] : TRIAL_KEYS.filter((t) => !selection[skill][t]).map((trial) => ({ skill, trial })))

export const skillStatus = (selection: SelectionMap) =>
  Object.fromEntries((Object.keys(selection) as SkillId[]).map((id) => [
    id, selection[id].status === 'not_administered' ? 'not_administered' : 'administered',
  ])) as Record<SkillId, SkillAdministration>

/** Casillas que cada evaluador debe decidir: criterios × intentos presentes. */
export const requiredSlots = (selection: SelectionMap, catalogVersion?: string): SlotKey[] =>
  slotKeysFor(
    (Object.keys(selection) as SkillId[]).filter((id) => selection[id].status === 'administered'),
    (skill) => TRIAL_KEYS.filter((t) => selection[skill][t] !== null),
    catalogVersion,
  )
