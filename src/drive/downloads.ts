// Cola de descargas de participantes. No sabe nada de React: el proveedor la
// conecta con la sesión, la carpeta y el inventario local.
//
// Un participante solo queda «listo» cuando su MP4 y su CSV están en la carpeta
// y sus huellas SHA-256 coinciden con las registradas. Un archivo que ya existe
// y coincide no se vuelve a descargar; uno distinto no se sobrescribe sin
// autorización explícita.
import { MAX_DOWNLOAD_BATCH, type DownloadAccessResponse, type DownloadFile } from '../domain/distribution/types.ts'
import type { FailureCode, WorkerIn, WorkerOut } from './download.worker.ts'

export type Phase = 'queued' | 'authorizing' | 'checking' | 'downloading' | 'done' | 'skipped' | 'conflict' | 'error' | 'cancelled'
export interface Item {
  case_id: string
  video_id: string
  /** Tamaño estimado antes de autorizar (MP4); luego, MP4 + CSV. */
  total: number
  bytes: number
  phase: Phase
  /** Archivo en curso. */
  current: 'video' | 'csv' | null
  message: string
  code: FailureCode | 'access' | 'conflict' | null
  /** Bytes por segundo (media móvil). */
  speed: number
  replace: boolean
}

export interface Deps {
  folder(): FileSystemDirectoryHandle | null
  access(caseIds: string[]): Promise<DownloadAccessResponse>
  token(): Promise<string>
  apiBase: string
  /** Huella de un archivo existente (MP4 grandes: en un worker). */
  hash(file: File): Promise<string>
  /** Los dos archivos verificados de un participante. */
  ready(files: { video: File; csv: File; videoSha: string }): Promise<void>
  concurrency?: number
  createWorker?: () => Worker
}

const ACTIVE: Phase[] = ['queued', 'authorizing', 'checking', 'downloading']

export class DownloadQueue {
  private items = new Map<string, Item>()
  private access = new Map<string, { video: DownloadFile; csv: DownloadFile }>()
  private running = new Map<string, Worker | null>()
  private listeners = new Set<() => void>()
  private snapshot: Item[] = []
  private pumping = false
  private readonly deps: Deps

  constructor(deps: Deps) { this.deps = deps }

  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l) } }
  getSnapshot = () => this.snapshot
  get(caseId: string) { return this.items.get(caseId) }
  busy() { return this.snapshot.some((i) => ACTIVE.includes(i.phase)) }

  /** Añade participantes. Los que ya están en cola o en curso no se repiten. */
  enqueue(list: readonly { case_id: string; video_id: string; size: number }[], options: { replace?: boolean } = {}) {
    for (const c of list) {
      const old = this.items.get(c.case_id)
      if (old && ACTIVE.includes(old.phase)) continue
      this.items.set(c.case_id, { case_id: c.case_id, video_id: c.video_id, total: c.size, bytes: 0, phase: 'queued', current: null, message: '', code: null, speed: 0, replace: options.replace ?? false })
    }
    this.emit()
    void this.pump()
  }

  cancel(caseId: string) {
    const item = this.items.get(caseId)
    if (!item || !ACTIVE.includes(item.phase)) return
    const worker = this.running.get(caseId)
    if (worker) worker.postMessage({ type: 'cancel' } satisfies WorkerIn)
    this.update(caseId, { phase: 'cancelled', message: 'Cancelada.', current: null })
    this.running.delete(caseId)
  }

  cancelAll() { for (const i of this.snapshot) this.cancel(i.case_id) }

  /** Cambio de usuario: se cancela todo y se olvidan las autorizaciones. */
  reset() {
    this.cancelAll()
    this.items.clear()
    this.access.clear()
    this.emit()
  }

  clearFinished() {
    for (const i of [...this.items.values()]) if (!ACTIVE.includes(i.phase)) this.items.delete(i.case_id)
    this.emit()
  }

  private update(caseId: string, patch: Partial<Item>) {
    const item = this.items.get(caseId)
    if (!item) return
    this.items.set(caseId, { ...item, ...patch })
    this.emit()
  }

  private emit() {
    this.snapshot = [...this.items.values()]
    for (const l of this.listeners) l()
  }

  private async pump() {
    if (this.pumping) return
    this.pumping = true
    try {
      for (;;) {
        const limit = this.deps.concurrency ?? 2
        const queued = this.snapshot.filter((i) => i.phase === 'queued')
        if (queued.length === 0 || this.running.size >= limit) break
        // Autoriza en bloque los siguientes (una sola llamada a la función).
        const batch = queued.filter((i) => !this.access.has(i.case_id)).slice(0, Math.min(MAX_DOWNLOAD_BATCH, 10))
        if (batch.length > 0) await this.authorize(batch.map((i) => i.case_id))
        const next = this.snapshot.find((i) => i.phase === 'queued' && this.access.has(i.case_id))
        if (!next) continue
        this.running.set(next.case_id, null)
        void this.process(next.case_id).finally(() => { this.running.delete(next.case_id); void this.pump() })
      }
    } finally { this.pumping = false }
  }

  private async authorize(caseIds: string[]) {
    for (const id of caseIds) this.update(id, { phase: 'authorizing', message: 'Comprobando su autorización…' })
    try {
      const response = await this.deps.access(caseIds)
      for (const r of response.items) {
        if (r.ok && r.video && r.csv) {
          this.access.set(r.case_id, { video: r.video, csv: r.csv })
          this.update(r.case_id, { phase: this.items.get(r.case_id)?.phase === 'cancelled' ? 'cancelled' : 'queued', total: r.video.size + r.csv.size, message: '' })
        } else this.update(r.case_id, { phase: 'error', code: 'access', message: r.error || 'No está autorizado a descargar este participante.' })
      }
      for (const id of caseIds) if (!response.items.some((r) => r.case_id === id)) this.update(id, { phase: 'error', code: 'access', message: 'El servidor no respondió por este participante.' })
    } catch (e) {
      for (const id of caseIds) this.update(id, { phase: 'error', code: 'access', message: e instanceof Error ? e.message : String(e) })
    }
  }

  /** ¿Ya existe y coincide? `true` = válido, `false` = no existe o está vacío, `'different'` = otro archivo. */
  private async existing(dir: FileSystemDirectoryHandle, f: DownloadFile): Promise<{ state: true; file: File } | { state: false } | { state: 'different' }> {
    let file: File
    try { file = await (await dir.getFileHandle(f.name)).getFile() } catch { return { state: false } }
    // Un archivo vacío es el resto de una descarga interrumpida: no hay nada que perder.
    if (file.size === 0) return { state: false }
    if (file.size !== f.size) return { state: 'different' }
    return (await this.deps.hash(file)) === f.sha256 ? { state: true, file } : { state: 'different' }
  }

  private async process(caseId: string) {
    const files = this.access.get(caseId)!
    const dir = this.deps.folder()
    if (!dir) return this.update(caseId, { phase: 'error', code: 'write', message: 'Elija primero la carpeta DIANA de este equipo.' })
    const item = this.items.get(caseId)!
    this.update(caseId, { phase: 'checking', message: 'Comprobando la carpeta…' })
    const found: Partial<Record<'video' | 'csv', File>> = {}
    let base = 0
    for (const kind of ['video', 'csv'] as const) {
      const check = await this.existing(dir, files[kind]).catch(() => ({ state: false as const }))
      if (this.items.get(caseId)?.phase === 'cancelled') return
      if (check.state === true) { found[kind] = check.file; base += files[kind].size }
      else if (check.state === 'different' && !item.replace) {
        return this.update(caseId, { phase: 'conflict', code: 'conflict', message: `Ya hay un archivo ${files[kind].name} distinto en la carpeta. No se sobrescribió.` })
      }
    }
    if (found.video && found.csv) {
      await this.deps.ready({ video: found.video, csv: found.csv, videoSha: files.video.sha256 })
      return this.update(caseId, { phase: 'skipped', bytes: item.total, message: 'Ya estaba en este equipo y coincide.' })
    }
    for (const kind of ['video', 'csv'] as const) {
      if (found[kind]) continue
      const outcome = await this.download(caseId, dir, files[kind], kind, base)
      if (outcome !== true) return
      base += files[kind].size
      found[kind] = await (await dir.getFileHandle(files[kind].name)).getFile()
    }
    await this.deps.ready({ video: found.video!, csv: found.csv!, videoSha: files.video.sha256 })
    this.update(caseId, { phase: 'done', current: null, bytes: this.items.get(caseId)!.total, message: 'Descargado y verificado.', speed: 0 })
  }

  private async download(caseId: string, dir: FileSystemDirectoryHandle, f: DownloadFile, kind: 'video' | 'csv', base: number): Promise<boolean> {
    let token: string
    try { token = await this.deps.token() } catch (e) {
      this.update(caseId, { phase: 'error', code: 'unauthorized', message: e instanceof Error ? e.message : String(e) })
      return false
    }
    const worker = this.deps.createWorker?.() ?? new Worker(new URL('./download.worker.ts', import.meta.url), { type: 'module' })
    this.running.set(caseId, worker)
    this.update(caseId, { phase: 'downloading', current: kind, message: kind === 'video' ? 'Descargando el video…' : 'Descargando el CSV…' })
    let last = { t: performance.now(), bytes: 0 }
    return new Promise<boolean>((resolve) => {
      const finish = (ok: boolean) => { worker.terminate(); resolve(ok) }
      worker.onmessage = ({ data }: MessageEvent<WorkerOut>) => {
        if (this.items.get(caseId)?.phase === 'cancelled') return finish(false)
        if (data.type === 'progress') {
          const now = performance.now()
          const item = this.items.get(caseId)!
          let speed = item.speed
          if (now - last.t > 700) { const inst = ((data.bytes - last.bytes) * 1000) / (now - last.t); speed = speed ? speed * 0.7 + inst * 0.3 : inst; last = { t: now, bytes: data.bytes } }
          this.update(caseId, { bytes: base + data.bytes, speed })
        } else if (data.type === 'need-token') {
          void this.deps.token().then((t) => worker.postMessage({ type: 'token', token: t } satisfies WorkerIn), () => worker.postMessage({ type: 'token', token: null } satisfies WorkerIn))
        } else if (data.type === 'done') finish(true)
        else {
          if (data.code !== 'cancelled') this.update(caseId, { phase: 'error', code: data.code, message: data.message, current: null, speed: 0 })
          finish(false)
        }
      }
      worker.onerror = () => { this.update(caseId, { phase: 'error', code: 'write', message: 'No se pudo iniciar la descarga en este navegador.' }); finish(false) }
      const url = `${this.deps.apiBase}/drive/v3/files/${encodeURIComponent(f.file_id)}?alt=media&supportsAllDrives=true`
      worker.postMessage({ type: 'start', dir, name: f.name, url, token, size: f.size, sha256: f.sha256 } satisfies WorkerIn)
    })
  }
}

export const formatBytes = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(2).replace('.', ',')} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : n >= 1e3 ? `${Math.round(n / 1e3)} KB` : `${n} B`
export const formatEta = (remaining: number, speed: number) => {
  if (speed <= 0) return ''
  const s = Math.round(remaining / speed)
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`
}
