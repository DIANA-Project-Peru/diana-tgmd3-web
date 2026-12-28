// Guardado automático de una evaluación. Sin React ni Firebase: el transporte
// se inyecta y todo el comportamiento se prueba en Node.
//
// - Cada cambio queda pendiente hasta que el servidor confirma la transacción.
// - Los pendientes se copian a un almacén de recuperación local por usuario y
//   evaluación; se borran al confirmarse.
// - Si la copia local falla (almacenamiento bloqueado o lleno) se dice: los
//   cambios están solo en memoria y no se anuncian como protegidos.
// - Si otra sesión cambió la misma casilla, no se sobrescribe: es un conflicto.
import type { Decision, SlotKey } from '../domain/tgmd3/types.ts'
import type { RecoveryStorage } from './recovery.ts'

export interface Draft {
  decisions: Partial<Record<SlotKey, Decision>>
  evidence: Partial<Record<SlotKey, number>>
  notes: Record<string, string>
}
export type DraftField = keyof Draft
export type DraftValue = string | number | null
export type Patch = { field: DraftField; key: string; value: DraftValue }[]

interface Pending { field: DraftField; key: string; value: DraftValue; base: DraftValue; sent: DraftValue[] }

export interface Conflict { field: DraftField; key: string; mine: DraftValue; theirs: DraftValue }

export type SaveStatus = 'saved' | 'saving' | 'pending' | 'offline' | 'unprotected' | 'error' | 'conflict'
export const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: 'Guardado',
  saving: 'Guardando…',
  pending: 'Pendiente de sincronización',
  offline: 'Sin conexión',
  unprotected: 'Recuperación local no disponible',
  error: 'Error al guardar',
  conflict: 'Conflicto de versión',
}

export interface Transport {
  /**
   * Lee el borrador vigente, llama a `decide` y, si devuelve cambios, los
   * escribe en la misma transacción. Devuelve el borrador leído.
   */
  transact(decide: (server: Draft) => Patch | null): Promise<Draft>
  isNetworkError(e: unknown): boolean
  message(e: unknown): string
}

export interface Snapshot {
  draft: Draft
  status: SaveStatus
  pendingCount: number
  conflicts: Conflict[]
  error: string | null
  savedAt: number | null
  /** false: este navegador no puede conservar una copia si se cierra. */
  recoverable: boolean
}

const BACKUP_FORMAT = 'diana-tgmd3-respaldo.1'

const valueAt = (draft: Draft, field: DraftField, key: string): DraftValue =>
  (draft[field] as Record<string, string | number | undefined>)[key] ?? null

export function applyPatch(draft: Draft, patch: Patch): Draft {
  const next = { decisions: { ...draft.decisions }, evidence: { ...draft.evidence }, notes: { ...draft.notes } }
  for (const { field, key, value } of patch) {
    const map = next[field] as Record<string, string | number>
    if (value === null || value === '') delete map[key]
    else map[key] = value
  }
  return next
}

interface Options {
  initial: Draft
  transport: Transport
  storage: RecoveryStorage | null
  storageKey: string
  delayMs?: number
  timeoutMs?: number
  isOnline?: () => boolean
}

export class DraftStore {
  private server: Draft
  private pending = new Map<string, Pending>()
  private conflicts: Conflict[] = []
  private status: SaveStatus = 'saved'
  private error: string | null = null
  private savedAt: number | null = null
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private running: Promise<void> | null = null
  private failures = 0
  private closed = false
  private recoverable = true
  private readonly options: Options
  private snapshot: Snapshot

  constructor(options: Options) {
    this.options = options
    this.server = options.initial
    this.probe()
    this.recover()
    this.snapshot = this.build()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getSnapshot = () => this.snapshot

  /** Empieza a enviar lo recuperado, si lo hay. */
  start() {
    this.closed = false
    if (this.pending.size > 0) this.schedule(0)
  }

  set(changes: Patch) {
    for (const { field, key, value } of changes) {
      const id = `${field}.${key}`
      const clean = value === '' ? null : value
      const previous = this.pending.get(id)
      const base = previous ? previous.base : valueAt(this.server, field, key)
      if (!previous?.sent.length && clean === base) this.pending.delete(id)
      else this.pending.set(id, { field, key, value: clean, base, sent: previous?.sent ?? [] })
    }
    this.persist()
    if (this.conflicts.length === 0) this.status = this.pending.size === 0 ? 'saved' : this.online() ? 'pending' : 'offline'
    this.emit()
    this.schedule(this.options.delayMs ?? 700)
  }

  /** Intenta guardar ya. Resuelve a true si no queda nada pendiente. */
  async flush(): Promise<boolean> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null }
    if (this.running) await this.running
    if (this.pending.size > 0 && this.conflicts.length === 0) {
      this.running = this.send().finally(() => { this.running = null })
      await this.running
    }
    return this.pending.size === 0
  }

  resolve(choice: 'mine' | 'theirs', conflict: Conflict) {
    const id = `${conflict.field}.${conflict.key}`
    const entry = this.pending.get(id)
    if (entry) {
      if (choice === 'mine') this.pending.set(id, { ...entry, base: conflict.theirs, sent: [] })
      else this.pending.delete(id)
    }
    this.conflicts = this.conflicts.filter((c) => c !== conflict)
    this.persist()
    this.status = this.conflicts.length > 0 ? 'conflict' : this.pending.size > 0 ? 'pending' : 'saved'
    this.emit()
    if (this.conflicts.length === 0) this.schedule(0)
  }

  close() {
    this.closed = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private online() { return this.options.isOnline?.() ?? true }

  private async send() {
    const batch = [...this.pending.values()].map((p) => ({ ...p }))
    this.status = 'saving'
    this.emit()
    let conflicts: Conflict[] = []
    const decide = (server: Draft): Patch | null => {
      conflicts = batch.flatMap((p) => {
        const now = valueAt(server, p.field, p.key)
        return now === p.base || now === p.value || p.sent.includes(now) ? [] : [{ field: p.field, key: p.key, mine: p.value, theirs: now }]
      })
      return conflicts.length > 0 ? null : batch.map(({ field, key, value }) => ({ field, key, value }))
    }
    for (const p of batch) this.pending.get(`${p.field}.${p.key}`)?.sent.push(p.value)
    try {
      const read = await withTimeout(this.options.transport.transact(decide), this.options.timeoutMs ?? 20000)
      this.failures = 0
      this.error = null
      if (conflicts.length > 0) {
        this.server = read
        this.conflicts = conflicts
        this.status = 'conflict'
      } else {
        this.server = applyPatch(read, batch)
        for (const p of batch) {
          const id = `${p.field}.${p.key}`
          const current = this.pending.get(id)
          if (!current) continue
          if (current.value === p.value) this.pending.delete(id)
          else this.pending.set(id, { ...current, base: p.value, sent: [] })
        }
        this.savedAt = Date.now()
        this.status = this.pending.size > 0 ? 'pending' : 'saved'
        if (this.pending.size > 0) this.schedule(this.options.delayMs ?? 700)
      }
      this.persist()
    } catch (e) {
      this.failures += 1
      const network = this.options.transport.isNetworkError(e)
      this.status = network ? 'offline' : 'error'
      this.error = this.options.transport.message(e)
      // Un rechazo del servidor no se arregla repitiendo: espera a la persona.
      if (network) this.schedule(Math.min(30000, 1000 * 2 ** this.failures))
    }
    this.emit()
  }

  private schedule(delay: number) {
    if (this.closed) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => { this.timer = null; void this.flush() }, delay)
  }

  private persist() {
    const { storage, storageKey } = this.options
    if (!storage) { this.recoverable = false; return }
    try {
      if (this.pending.size === 0) return storage.removeItem(storageKey)
      storage.setItem(storageKey, JSON.stringify([...this.pending.values()]))
      this.recoverable = true
    } catch {
      this.recoverable = false
      // Una copia anterior e incompleta sería engañosa al recuperar.
      try { storage.removeItem(storageKey) } catch { /* bloqueado */ }
    }
  }

  /** Avisa antes de la primera decisión si este navegador no puede guardar. */
  private probe() {
    const { storage, storageKey } = this.options
    try {
      if (!storage) throw new Error('sin almacenamiento')
      storage.setItem(`${storageKey}?`, '1')
      storage.removeItem(`${storageKey}?`)
    } catch { this.recoverable = false }
  }

  /** Respaldo manual de lo que el servidor aún no confirmó. */
  backup(): string {
    return JSON.stringify({ format: BACKUP_FORMAT, key: this.options.storageKey, pending: [...this.pending.values()].map(({ field, key, value, base }) => ({ field, key, value, base })) }, null, 2)
  }

  /** Restaura un respaldo de esta misma evaluación y usuario. Devuelve cuántos cambios. */
  restore(text: string): number {
    let data: { format?: string; key?: string; pending?: Pending[] }
    try { data = JSON.parse(text) } catch { throw new Error('El archivo no es un respaldo válido.') }
    if (data.format !== BACKUP_FORMAT || !Array.isArray(data.pending)) throw new Error('El archivo no es un respaldo válido.')
    if (data.key !== this.options.storageKey) throw new Error('El respaldo pertenece a otra evaluación o a otro usuario.')
    // Conserva el valor base original: si el servidor cambió, será un conflicto.
    const added = data.pending.filter((p) => !this.pending.has(`${p.field}.${p.key}`) && this.load(p))
    this.persist()
    if (added.length > 0) this.status = 'pending'
    this.emit()
    this.schedule(0)
    return added.length
  }

  private load(p: Pending): boolean {
    const valid = ['decisions', 'evidence', 'notes'].includes(p.field) && typeof p.key === 'string' && (p.value === null || ['string', 'number'].includes(typeof p.value))
    if (valid) this.pending.set(`${p.field}.${p.key}`, { field: p.field, key: p.key, value: p.value, base: p.base ?? null, sent: Array.isArray(p.sent) ? p.sent : [] })
    return valid
  }

  private recover() {
    const { storage, storageKey } = this.options
    try {
      const raw = storage?.getItem(storageKey)
      if (!raw) return
      for (const p of JSON.parse(raw) as Pending[]) this.load(p)
      if (this.pending.size > 0) this.status = 'pending'
    } catch { try { storage?.removeItem(storageKey) } catch { /* bloqueado */ } }
  }

  private build(): Snapshot {
    return {
      draft: applyPatch(this.server, [...this.pending.values()]),
      // Sin copia local, «pendiente» o «sin conexión» darían una seguridad falsa.
      status: !this.recoverable && (this.status === 'pending' || this.status === 'offline') ? 'unprotected' : this.status,
      recoverable: this.recoverable, pendingCount: this.pending.size, conflicts: this.conflicts, error: this.error, savedAt: this.savedAt,
    }
  }

  private emit() {
    this.snapshot = this.build()
    for (const listener of this.listeners) listener()
  }
}

class TimeoutError extends Error { readonly code = 'timeout' }

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError('El servidor tarda en responder.')), ms)
    promise.then((v) => { clearTimeout(timer); resolve(v) }, (e) => { clearTimeout(timer); reject(e) })
  })
}
