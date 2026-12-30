import { arrayUnion, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore/lite'
import { ID_PATTERN, type UserProfile } from '../domain/model.ts'
import { lotDocId, MAX_LOT_SIZE, type Lot, type LotStatus } from '../domain/distribution/types.ts'
import { eq, getOne, list, ref } from './refs.ts'

const byId = (a: Lot, b: Lot) => a.lot_id.localeCompare(b.lot_id, 'es', { numeric: true })
export const listLots = async (campaignId: string) => (await list<Lot>('lots', eq('campaign_id', campaignId))).sort(byId)
export const getLot = (campaignId: string, lotId: string) => getOne<Lot>('lots', lotDocId(campaignId, lotId))

/** Siguiente código libre: L01, L02… */
export const nextLotId = (lots: readonly Lot[]) => {
  const used = new Set(lots.map((l) => l.lot_id))
  for (let n = 1; ; n += 1) { const id = `L${String(n).padStart(2, '0')}`; if (!used.has(id)) return id }
}

export async function createLot(actor: UserProfile, campaignId: string, lotId: string, name: string, videoIds: readonly string[] = []): Promise<void> {
  if (!ID_PATTERN.test(lotId) || lotId.includes('__')) throw new Error('El código del lote solo admite letras, números, guion y guion bajo simple.')
  if (!name.trim()) throw new Error('Escriba un nombre para el lote.')
  if (await getLot(campaignId, lotId)) throw new Error('Ya existe un lote con ese código en este estudio.')
  await setDoc(ref('lots', lotDocId(campaignId, lotId)), {
    lot_id: lotId, campaign_id: campaignId, name: name.trim(), status: 'open', video_ids: [...new Set(videoIds)].slice(0, MAX_LOT_SIZE),
    created_by: actor.uid, created_at: serverTimestamp(), updated_at: serverTimestamp(),
  })
}

export const renameLot = (lot: Lot, name: string) => updateDoc(ref('lots', lotDocId(lot.campaign_id, lot.lot_id)), { name: name.trim(), updated_at: serverTimestamp() })
export const setLotStatus = (lot: Lot, status: LotStatus) => updateDoc(ref('lots', lotDocId(lot.campaign_id, lot.lot_id)), { status, updated_at: serverTimestamp() })

export async function addToLot(lot: Lot, videoIds: readonly string[]): Promise<void> {
  const fresh = [...new Set(videoIds)].filter((v) => !lot.video_ids.includes(v))
  if (fresh.length === 0) return
  if (lot.video_ids.length + fresh.length > MAX_LOT_SIZE) throw new Error(`Un lote admite como máximo ${MAX_LOT_SIZE} participantes.`)
  await updateDoc(ref('lots', lotDocId(lot.campaign_id, lot.lot_id)), { video_ids: arrayUnion(...fresh), updated_at: serverTimestamp() })
}

/**
 * Retira participantes del lote. Solo si no tienen asignaciones de este lote en
 * curso: lo ya enviado se conserva en el historial, aunque deje de listarse aquí.
 */
export async function removeFromLot(lot: Lot, videoIds: readonly string[], busy: ReadonlySet<string>): Promise<void> {
  const blocked = videoIds.filter((v) => busy.has(v))
  if (blocked.length > 0) throw new Error(`No se pueden retirar porque tienen evaluaciones de este lote sin terminar: ${blocked.join(', ')}. Retire antes esas asignaciones.`)
  await updateDoc(ref('lots', lotDocId(lot.campaign_id, lot.lot_id)), { video_ids: lot.video_ids.filter((v) => !videoIds.includes(v)), updated_at: serverTimestamp() })
}
