// Descarga un archivo de Google Drive directamente a la carpeta elegida.
// - Escribe por trozos (streaming): el video nunca está entero en memoria.
// - createWritable escribe en un archivo temporal que solo sustituye al
//   definitivo al cerrar: una descarga interrumpida no deja un archivo a medias.
// - Calcula el SHA-256 mientras descarga; si no coincide con el registrado,
//   descarta el archivo.
// - Si se corta la red, reanuda con Range desde el último byte escrito, después
//   de comprobar que el servidor devuelve exactamente ese rango.
import { Sha256 } from '../domain/sha256.ts'

export interface DownloadRequest {
  type: 'start'
  dir: FileSystemDirectoryHandle
  name: string
  url: string
  token: string
  size: number
  sha256: string
  /** Sin datos durante este tiempo, la conexión se da por perdida y se reanuda. */
  stallMs?: number
}
export type WorkerIn = DownloadRequest | { type: 'token'; token: string | null } | { type: 'cancel' }
export type FailureCode = 'forbidden' | 'not_found' | 'unauthorized' | 'no_space' | 'corrupt' | 'network' | 'cancelled' | 'write'
export type WorkerOut =
  | { type: 'progress'; bytes: number; total: number }
  | { type: 'need-token' }
  | { type: 'done'; sha256: string }
  | { type: 'error'; code: FailureCode; message: string }

const scope = self as unknown as { onmessage: ((e: MessageEvent<WorkerIn>) => void) | null; postMessage(m: WorkerOut): void }
const MAX_RETRIES = 6
let cancelled = false
let abort: AbortController | null = null
let waiting: ((token: string | null) => void) | null = null

class Failure extends Error {
  readonly code: FailureCode
  constructor(code: FailureCode, message: string) { super(message); this.code = code }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

scope.onmessage = ({ data }) => {
  if (data.type === 'cancel') { cancelled = true; abort?.abort(); waiting?.(null) }
  else if (data.type === 'token') waiting?.(data.token)
  else void run(data)
}

function writeError(e: unknown): Failure {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'QuotaExceededError') return new Failure('no_space', 'No queda espacio suficiente en el disco. Libere espacio y vuelva a intentarlo.')
  if (name === 'NotAllowedError' || name === 'SecurityError') return new Failure('write', 'El navegador ya no permite escribir en la carpeta. Vuelva a elegirla.')
  return new Failure('write', 'No se pudo escribir el archivo en la carpeta (¿disco lleno o carpeta movida?).')
}

async function run(job: DownloadRequest) {
  let existed = true
  try { await job.dir.getFileHandle(job.name) } catch { existed = false }
  let writable: FileSystemWritableFileStream | null = null
  try {
    const handle = await job.dir.getFileHandle(job.name, { create: true })
    writable = await handle.createWritable({ keepExistingData: false })
    const hash = new Sha256()
    let written = 0
    let token = job.token
    let retries = 0
    while (written < job.size) {
      if (cancelled) throw new Failure('cancelled', 'Descarga cancelada.')
      abort = new AbortController()
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
      if (written > 0) headers.Range = `bytes=${written}-`
      let response: Response
      try {
        response = await fetch(job.url, { headers, signal: abort.signal, cache: 'no-store', credentials: 'omit' })
      } catch {
        if (cancelled) throw new Failure('cancelled', 'Descarga cancelada.')
        if (++retries > MAX_RETRIES) throw new Failure('network', 'Se perdió la conexión varias veces. Vuelva a intentarlo cuando la red sea estable.')
        await sleep(Math.min(15_000, 1000 * 2 ** retries))
        continue
      }
      if (response.status === 401) {
        scope.postMessage({ type: 'need-token' })
        const fresh = await new Promise<string | null>((resolve) => { waiting = resolve })
        waiting = null
        if (!fresh) throw new Failure('unauthorized', 'La autorización de Google caducó. Vuelva a vincular su cuenta y reintente.')
        token = fresh
        continue
      }
      if (response.status === 403) throw new Failure('forbidden', 'Google Drive denegó el acceso a este archivo. Puede que se haya retirado la asignación; pida al administrador que actualice los accesos.')
      if (response.status === 404) throw new Failure('not_found', 'El archivo ya no está en Google Drive. Avise al administrador.')
      if (response.status === 429 || response.status >= 500) {
        if (++retries > MAX_RETRIES) throw new Failure('network', 'Google Drive no responde. Vuelva a intentarlo más tarde.')
        await sleep(Math.min(20_000, 1500 * 2 ** retries))
        continue
      }
      if (written > 0) {
        // Solo se acepta la continuación exacta: otro tamaño o inicio significa otro archivo.
        const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('Content-Range') ?? '')
        if (response.status !== 206 || !range || Number(range[1]) !== written || Number(range[3]) !== job.size) {
          throw new Failure('corrupt', 'El servidor no reanudó la descarga en el punto esperado; el archivo pudo cambiar. Vuelva a descargarlo desde el principio.')
        }
      } else if (response.status !== 200) {
        throw new Failure('network', `Google Drive respondió con un error (${response.status}).`)
      }
      if (!response.body) throw new Failure('network', 'Respuesta vacía de Google Drive.')
      const reader = response.body.getReader()
      // Una conexión puede quedarse muda sin cerrarse (túnel, wifi): se vigila.
      const controller = abort
      let watchdog = setTimeout(() => controller.abort(), job.stallMs ?? 30_000)
      try {
        for (;;) {
          const { done, value } = await reader.read()
          clearTimeout(watchdog)
          watchdog = setTimeout(() => controller.abort(), job.stallMs ?? 30_000)
          if (done) break
          if (written + value.byteLength > job.size) throw new Failure('corrupt', 'El archivo de Drive es más grande que el registrado. No se usará.')
          try { await writable.write(value) } catch (e) { throw writeError(e) }
          hash.update(value)
          written += value.byteLength
          retries = 0
          scope.postMessage({ type: 'progress', bytes: written, total: job.size })
        }
      } catch (e) {
        clearTimeout(watchdog)
        if (e instanceof Failure) throw e
        if (cancelled) throw new Failure('cancelled', 'Descarga cancelada.')
        // Corte a mitad: se reanuda desde `written`.
        if (++retries > MAX_RETRIES) throw new Failure('network', 'Se perdió la conexión varias veces. Vuelva a intentarlo cuando la red sea estable.')
        await sleep(Math.min(15_000, 1000 * 2 ** retries))
        continue
      }
      clearTimeout(watchdog)
      if (written < job.size && ++retries > MAX_RETRIES) throw new Failure('network', 'La descarga terminó antes de tiempo varias veces.')
    }
    const sha = hash.digestHex()
    if (sha !== job.sha256) throw new Failure('corrupt', 'El archivo descargado no coincide con la huella registrada (SHA-256). Se descartó.')
    try { await writable.close() } catch (e) { throw writeError(e) }
    writable = null
    scope.postMessage({ type: 'done', sha256: sha })
  } catch (e) {
    const failure = e instanceof Failure ? e : writeError(e)
    // Nada a medias: se descarta lo temporal y el archivo vacío que se creó.
    if (writable) await writable.abort().catch(() => {})
    if (!existed) await job.dir.removeEntry(job.name).catch(() => {})
    scope.postMessage({ type: 'error', code: failure.code, message: failure.message })
  }
}
