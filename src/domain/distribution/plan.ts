// Distribución de participantes entre evaluadores. Función pura: previsualizar
// no escribe nada y, con la misma semilla y los mismos datos, el resultado es
// idéntico. Nunca propone una pareja caso–evaluador que ya exista.
import { Sha256 } from '../sha256.ts'

export type DistributionMethod = 'equal' | 'size' | 'random' | 'same'
export const METHOD_LABEL: Record<DistributionMethod, string> = {
  equal: 'Repartir equitativamente',
  size: 'Equilibrar por tamaño',
  random: 'Selección aleatoria',
  same: 'Asignar el mismo conjunto',
}

export interface PlanCase { case_id: string; video_id: string; video_size: number }
export interface PlanAssignment { case_id: string; rater_uid: string; status: string; video_size?: number }
export interface PlanRater { uid: string; code: string }

export interface PlanOptions {
  method: DistributionMethod
  /** Evaluadores por participante (1 = revisión individual; 2 o 3 = concordancia). Con «same», todos. */
  perCase: number
  /** Texto de la semilla. La misma semilla repite la misma distribución. */
  seed: string
  /** Muestra aleatoria reproducible de este tamaño (p. ej. piloto); null = todos. */
  sample: number | null
  /** Omitir participantes que ya tienen alguna asignación vigente. */
  onlyUndistributed: boolean
  /** Contar lo que cada evaluador tiene pendiente al repartir. */
  countPending: boolean
}

export interface PlannedPair { case_id: string; video_id: string; rater_uid: string; rater_code: string; video_size: number }
export interface RaterSummary { uid: string; code: string; added: number; bytes: number; pending_before: number; pending_after: number }
export interface Skipped { case_id: string; video_id: string; reason: 'already_distributed' | 'already_assigned' | 'not_enough_raters' }
export interface DistributionPlan { pairs: PlannedPair[]; raters: RaterSummary[]; skipped: Skipped[]; cases: number; perCase: number }

const OPEN = new Set(['assigned', 'in_progress', 'reopened'])
const natural = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true })

/** Generador reproducible (mulberry32) a partir del SHA-256 de la semilla. */
export function seededRandom(seed: string): () => number {
  const digest = new Sha256().update(new TextEncoder().encode(seed)).digestHex()
  let state = Number.parseInt(digest.slice(0, 8), 16) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffled<T>(items: readonly T[], seed: string): T[] {
  const random = seededRandom(seed)
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function planDistribution(cases: readonly PlanCase[], assignments: readonly PlanAssignment[], raters: readonly PlanRater[], options: PlanOptions): DistributionPlan {
  const live = assignments.filter((a) => a.status !== 'withdrawn')
  const taken = new Set(live.map((a) => `${a.case_id}|${a.rater_uid}`))
  const distributed = new Set(live.map((a) => a.case_id))
  // El objetivo es el total de evaluadores vigentes del caso, sean o no del equipo elegido.
  const current = new Map<string, number>()
  for (const a of live) current.set(a.case_id, (current.get(a.case_id) ?? 0) + 1)
  const sizes = new Map(cases.map((c) => [c.case_id, c.video_size]))
  const team = [...raters].sort((a, b) => natural(a.code, b.code))
  const perCase = options.method === 'same' ? team.length : Math.max(1, Math.min(options.perCase, team.length))

  const skipped: Skipped[] = []
  let pool = [...cases].sort((a, b) => natural(a.video_id, b.video_id))
  if (options.onlyUndistributed) {
    pool = pool.filter((c) => {
      if (!distributed.has(c.case_id)) return true
      skipped.push({ case_id: c.case_id, video_id: c.video_id, reason: 'already_distributed' })
      return false
    })
  }
  if (options.sample !== null) pool = shuffled(pool, `${options.seed}|muestra`).slice(0, Math.max(0, options.sample)).sort((a, b) => natural(a.video_id, b.video_id))
  const order = options.method === 'random' ? shuffled(pool, options.seed)
    : options.method === 'size' ? [...pool].sort((a, b) => b.video_size - a.video_size || natural(a.video_id, b.video_id))
      : pool

  const pending = new Map(team.map((r) => [r.uid, live.filter((a) => a.rater_uid === r.uid && OPEN.has(a.status))]))
  const load = new Map(team.map((r) => {
    const own = options.countPending ? pending.get(r.uid)! : []
    return [r.uid, { count: own.length, bytes: own.reduce((s, a) => s + (a.video_size ?? sizes.get(a.case_id) ?? 0), 0) }]
  }))
  const added = new Map(team.map((r) => [r.uid, { count: 0, bytes: 0 }]))
  const pairs: PlannedPair[] = []

  for (const c of order) {
    const free = team.filter((r) => !taken.has(`${c.case_id}|${r.uid}`))
    if (free.length === 0) { skipped.push({ case_id: c.case_id, video_id: c.video_id, reason: 'already_assigned' }); continue }
    const needed = options.method === 'same' ? free.length : perCase - (current.get(c.case_id) ?? 0)
    if (needed <= 0) { skipped.push({ case_id: c.case_id, video_id: c.video_id, reason: 'already_assigned' }); continue }
    if (free.length < needed && options.method !== 'same') { skipped.push({ case_id: c.case_id, video_id: c.video_id, reason: 'not_enough_raters' }); continue }
    const metric = (uid: string) => options.method === 'size' ? load.get(uid)!.bytes : load.get(uid)!.count
    const chosen = options.method === 'same' ? free
      : [...free].sort((a, b) => metric(a.uid) - metric(b.uid) || natural(a.code, b.code)).slice(0, needed)
    for (const r of chosen) {
      pairs.push({ case_id: c.case_id, video_id: c.video_id, rater_uid: r.uid, rater_code: r.code, video_size: c.video_size })
      for (const m of [load.get(r.uid)!, added.get(r.uid)!]) { m.count += 1; m.bytes += c.video_size }
    }
  }

  return {
    pairs: pairs.sort((a, b) => natural(a.rater_code, b.rater_code) || natural(a.video_id, b.video_id)),
    raters: team.map((r) => {
      const before = pending.get(r.uid)!.length
      return { uid: r.uid, code: r.code, added: added.get(r.uid)!.count, bytes: added.get(r.uid)!.bytes, pending_before: before, pending_after: before + added.get(r.uid)!.count }
    }),
    skipped,
    cases: new Set(pairs.map((p) => p.case_id)).size,
    perCase,
  }
}
