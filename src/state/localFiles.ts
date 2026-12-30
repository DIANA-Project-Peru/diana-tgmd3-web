import { createContext, useContext, useEffect, useState } from 'react'
import type { LocalItem } from '../media/inventory.ts'

export interface LocalFilesApi {
  items: LocalItem[]
  loading: boolean
  error: string | null
  find(videoId: string): LocalItem | undefined
  /** Reemplaza el inventario; con `add` conserva lo ya abierto. */
  load(files: Iterable<File>, add?: boolean): Promise<void>
  pick(): Promise<void>
  /** Huella del MP4; se calcula una vez por archivo y sesión. */
  hash(item: LocalItem, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<string>
  cachedHash(item: LocalItem): string | null
  /**
   * Comprueba que los archivos siguen siendo los que se abrieron. El navegador
   * niega la lectura si cambiaron en disco; entonces el par deja de ser válido.
   */
  recheck(item: LocalItem): Promise<boolean>
  /** Carpeta DIANA recordada (con permiso de escritura), o null. */
  folder: FileSystemDirectoryHandle | null
  /** `prompt`: hay carpeta recordada pero el navegador pide confirmar el permiso. */
  access: FolderAccess
  /** Elige la carpeta de trabajo con permiso de escritura y la recuerda. */
  chooseFolder(): Promise<boolean>
  /** Vuelve a pedir el permiso de la carpeta recordada (desde un clic). */
  reconnect(): Promise<boolean>
  /** Olvida la carpeta en este navegador. No borra ningún archivo. */
  forget(): Promise<void>
  /** Relee la carpeta: archivos nuevos, borrados o cambiados. */
  refresh(): Promise<void>
  /** Registra la huella ya comprobada de un archivo (descarga verificada). */
  remember(file: File, sha256: string): void
}

export type FolderAccess = 'none' | 'prompt' | 'granted'

export const LocalFilesContext = createContext<LocalFilesApi | null>(null)

export function useLocalFiles(): LocalFilesApi {
  const value = useContext(LocalFilesContext)
  if (!value) throw new Error('Falta LocalFilesProvider')
  return value
}

export interface Expected { video_id: string; video_sha256: string; csv_sha256: string }

export type Verification =
  | { state: 'missing' | 'invalid' | 'csv_changed' | 'video_changed' | 'failed'; message: string; item: LocalItem | null }
  | { state: 'verifying'; progress: number; item: LocalItem }
  | { state: 'verified'; item: LocalItem & { video: File } }

/** Comprueba que los archivos locales son exactamente los del caso. */
export function useVerification(expected: Expected | null): Verification | null {
  const files = useLocalFiles()
  const item = expected ? files.find(expected.video_id) : undefined
  const [run, setRun] = useState<{ item: LocalItem; progress: number; sha: string | null; error: string | null } | null>(null)
  const cached = item ? files.cachedHash(item) : null
  const hash = files.hash
  const usable = Boolean(item?.ready && expected && item.csvSha256 === expected.csv_sha256)

  useEffect(() => {
    if (!item || !usable || cached) return
    const abort = new AbortController()
    hash(item, (progress) => setRun({ item, progress, sha: null, error: null }), abort.signal)
      .then((sha) => setRun({ item, progress: 1, sha, error: null }))
      .catch((e: unknown) => { if (!abort.signal.aborted) setRun({ item, progress: 0, sha: null, error: e instanceof Error ? e.message : String(e) }) })
    return () => abort.abort()
  }, [item, usable, cached, hash])

  if (!expected) return null
  if (!item) return { state: 'missing', message: `Seleccione la carpeta de videos para continuar. Debe contener ${expected.video_id}.mp4 y ${expected.video_id}.csv.`, item: null }
  if (!item.ready) return { state: 'invalid', message: item.issues.filter((i) => i.severity === 'error').map((i) => i.message).join(' '), item }
  if (item.csvSha256 !== expected.csv_sha256) {
    return { state: 'csv_changed', item, message: 'La segmentación ha cambiado: el CSV de este equipo no es el que se registró para el caso. No se mezclan segmentaciones: avise a su administrador, que puede entregarle el archivo correcto o crear una versión nueva.' }
  }
  const current = run?.item === item ? run : null
  if (current?.error) return { state: 'failed', message: current.error, item }
  const sha = cached ?? current?.sha
  if (!sha) return { state: 'verifying', progress: current?.progress ?? 0, item }
  if (sha !== expected.video_sha256) return { state: 'video_changed', item, message: 'El video no corresponde a la evaluación registrada: la huella SHA-256 no coincide. Avise a su administrador.' }
  return { state: 'verified', item: item as LocalItem & { video: File } }
}
