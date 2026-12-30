// Estado del material de un participante en este equipo. Solo afirma lo que el
// navegador puede comprobar: sin carpeta abierta es «No comprobado», nunca «Ausente».
import type { Tone } from '../ui/Badge.tsx'
import type { LocalFilesApi } from '../state/localFiles.ts'
import type { Item } from './downloads.ts'
import { formatBytes } from './downloads.ts'

export type LocalKind = 'unchecked' | 'absent' | 'partial' | 'present' | 'verified' | 'mismatch' | 'invalid' | 'busy' | 'error' | 'conflict'
export interface LocalState { kind: LocalKind; label: string; tone: Tone; detail: string }

interface Expected { video_id: string; video_sha256: string; csv_sha256: string }

export function localState(files: Pick<LocalFilesApi, 'items' | 'find' | 'cachedHash' | 'folder' | 'access'>, c: Expected, job?: Item): LocalState {
  if (job && ['queued', 'authorizing', 'checking', 'downloading'].includes(job.phase)) {
    const percent = job.total > 0 ? Math.floor((job.bytes / job.total) * 100) : 0
    const label = job.phase === 'downloading' ? `Descargando ${percent} %` : job.phase === 'checking' ? 'Comprobando' : job.phase === 'authorizing' ? 'Autorizando' : 'En cola'
    return { kind: 'busy', label, tone: 'progress', detail: job.phase === 'downloading' ? `${formatBytes(job.bytes)} de ${formatBytes(job.total)}` : job.message }
  }
  if (job?.phase === 'error') return { kind: 'error', label: 'Error de descarga', tone: 'bad', detail: job.message }
  if (job?.phase === 'conflict') return { kind: 'conflict', label: 'Archivo distinto', tone: 'bad', detail: job.message }
  const item = files.find(c.video_id)
  if (!item) {
    const checked = files.items.length > 0 || (files.folder !== null && files.access === 'granted')
    return checked ? { kind: 'absent', label: 'Ausente', tone: 'wait', detail: 'No está en la carpeta de este equipo.' }
      : { kind: 'unchecked', label: 'No comprobado', tone: 'pending', detail: 'Abra o elija la carpeta DIANA para comprobarlo.' }
  }
  // Falta uno de los dos archivos (o quedó vacío): se puede completar descargando.
  if (!item.video || !item.csv || item.video.size === 0 || item.csv.size === 0) {
    return { kind: 'partial', label: 'Incompleto', tone: 'wait', detail: !item.csv || item.csv.size === 0 ? 'Falta el CSV en la carpeta.' : 'Falta el video en la carpeta.' }
  }
  if (!item.ready) return { kind: 'invalid', label: 'Con incidencias', tone: 'bad', detail: item.issues.find((i) => i.severity === 'error')?.message ?? '' }
  if (item.csvSha256 !== c.csv_sha256) return { kind: 'mismatch', label: 'CSV distinto al registrado', tone: 'bad', detail: 'El CSV de la carpeta no es el registrado.' }
  const hash = files.cachedHash(item)
  if (hash) return hash === c.video_sha256 ? { kind: 'verified', label: 'Verificado', tone: 'ok', detail: 'Video y CSV coinciden con lo registrado.' } : { kind: 'mismatch', label: 'Video distinto al registrado', tone: 'bad', detail: 'La huella del video no coincide.' }
  return { kind: 'present', label: 'Disponible', tone: 'info', detail: 'Se verificará la huella del video al abrirlo.' }
}

/** Lo que cuenta como «en este equipo» para decidir qué descargar. */
export const isLocal = (s: LocalState) => s.kind === 'verified' || s.kind === 'present'
