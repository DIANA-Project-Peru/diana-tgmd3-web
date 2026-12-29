import type { NotObservableReason, SkillId } from '../domain/tgmd3/types.ts'

export const REASON_LABEL: Record<NotObservableReason, string> = {
  out_of_frame: 'Fuera del encuadre',
  occluded: 'Oclusión',
  video_quality: 'Calidad insuficiente del video',
  segment_truncated: 'Segmento truncado',
  other: 'Otro motivo',
}

/** m:ss.cc sobre centésimas enteras, para no mostrar 60.00 s. */
export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 100))
  const [m, s, c] = [Math.floor(total / 6000), Math.floor(total / 100) % 60, total % 100]
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`
}

export function formatDate(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    return (value as { toDate(): Date }).toDate().toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })
  }
  return '—'
}

export function download(name: string, body: string | Uint8Array<ArrayBuffer>, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

/** Nombres cortos para la navegación; el nombre completo está en el catálogo. */
export const SHORT_SKILL: Record<SkillId, string> = {
  run: 'Carrera', gallop: 'Galope', hop: 'Salto en un pie', skip: 'Skip', horizontal_jump: 'Salto horiz.', slide: 'Desp. lateral',
  strike_two_hands: 'Golpe 2 manos', strike_one_hand: 'Golpe 1 mano', dribble_one_hand: 'Bote', catch_two_hands: 'Recepción', kick: 'Patear',
  overhand_throw: 'Lanz. encima', underhand_throw: 'Lanz. debajo',
}

/** Nombres de la lista ampliada. */
export const NAV_SKILL: Record<SkillId, string> = {
  run: 'Carrera', gallop: 'Galope', hop: 'Salto en un pie', skip: 'Skip', horizontal_jump: 'Salto horizontal', slide: 'Desplazamiento lateral',
  strike_two_hands: 'Golpe con dos manos', strike_one_hand: 'Golpe con una mano', dribble_one_hand: 'Bote', catch_two_hands: 'Recepción', kick: 'Patear',
  overhand_throw: 'Lanzamiento superior', underhand_throw: 'Lanzamiento inferior',
}
