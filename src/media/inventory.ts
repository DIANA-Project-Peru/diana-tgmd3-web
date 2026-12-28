// Empareja MP4 y CSV por nombre base y valida cada segmentación. Solo lee los
// CSV; los videos no se abren aquí.
import { readSegmentation, type Segmentation, type SegmentationIssue } from '../domain/segmentation/index.ts'
import { ID_PATTERN } from '../domain/model.ts'

export interface LocalItem {
  id: string
  video: File | null
  csv: File | null
  /** SHA-256 de los bytes del CSV. */
  csvSha256: string | null
  segmentation: Segmentation | null
  issues: SegmentationIssue[]
  /** Se puede trabajar con este par. */
  ready: boolean
}

const MAX_CSV_BYTES = 2_000_000
export const isVideoId = (id: string) => ID_PATTERN.test(id) && !id.includes('__')

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function buildInventory(files: Iterable<File>): Promise<LocalItem[]> {
  const pairs = new Map<string, { video: File[]; csv: File[] }>()
  for (const file of files) {
    const match = /^([^.].*)\.(mp4|csv)$/i.exec(file.name)
    if (!match) continue
    const entry = pairs.get(match[1]) ?? { video: [], csv: [] }
    entry[match[2].toLowerCase() === 'mp4' ? 'video' : 'csv'].push(file)
    pairs.set(match[1], entry)
  }
  const items = await Promise.all([...pairs].map(([id, pair]) => inspect(id, pair.video, pair.csv)))
  return items.sort((a, b) => a.id.localeCompare(b.id, 'es', { numeric: true }))
}

async function inspect(id: string, videos: File[], csvs: File[]): Promise<LocalItem> {
  const item: LocalItem = { id, video: videos[0] ?? null, csv: csvs[0] ?? null, csvSha256: null, segmentation: null, issues: [], ready: false }
  const error = (code: SegmentationIssue['code'], message: string) => { item.issues.push({ code, severity: 'error', message }) }
  if (!isVideoId(id)) error('source_mismatch', 'El nombre del archivo no es un código válido (letras, números, guion y guion bajo simple).')
  if (videos.length > 1 || csvs.length > 1) error('duplicate_file', 'Hay más de un archivo con este nombre en la carpeta.')
  if (!item.video) error('video_missing', 'Falta el video MP4.')
  if (!item.csv) error('csv_missing', 'Falta el CSV de tiempos.')
  else if (item.csv.size > MAX_CSV_BYTES) error('csv_too_large', 'El CSV es demasiado grande para ser una segmentación.')
  else {
    try {
      const bytes = await item.csv.arrayBuffer()
      item.csvSha256 = await sha256Hex(bytes)
      const result = readSegmentation(new TextDecoder('utf-8', { fatal: true }).decode(bytes), id)
      item.segmentation = result.segmentation
      item.issues.push(...result.issues)
    } catch {
      error('csv_unreadable', 'No se pudo leer el CSV. Compruebe que esté en UTF-8 y que el archivo siga disponible.')
    }
  }
  item.ready = item.segmentation !== null && item.video !== null && !item.issues.some((i) => i.severity === 'error')
  return item
}
