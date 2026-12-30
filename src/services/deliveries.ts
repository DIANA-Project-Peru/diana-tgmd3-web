import { serverTimestamp, setDoc, updateDoc } from 'firebase/firestore/lite'
import type { UserProfile } from '../domain/model.ts'
import type { Delivery, Lot } from '../domain/distribution/types.ts'
import { eq, getOne, list, ref } from './refs.ts'

/** 128 bits aleatorios en base64url: no se puede adivinar, pero tampoco autoriza por sí solo. */
export function randomId(bytes = 16): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes))
  return btoa(String.fromCharCode(...raw)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export const getDelivery = (id: string) => getOne<Delivery>('deliveries', id)
export const listDeliveries = () => list<Delivery>('deliveries')
export const listMyDeliveries = (uid: string) => list<Delivery>('deliveries', eq('rater_uid', uid), eq('status', 'active'))
export const deliveryUrl = (id: string) => `${window.location.origin}/descargas/${id}`

export async function createDelivery(actor: UserProfile, rater: Pick<UserProfile, 'uid' | 'code'>, campaignId: string, lot: Lot | null): Promise<Delivery> {
  const value: Delivery = {
    delivery_id: randomId(), rater_uid: rater.uid, rater_code: rater.code, campaign_id: campaignId, lot_id: lot?.lot_id ?? null,
    lot_name: lot?.name ?? '', status: 'active', created_by: actor.uid,
  }
  await setDoc(ref('deliveries', value.delivery_id), { ...value, created_at: serverTimestamp(), updated_at: serverTimestamp() })
  return value
}

export const revokeDelivery = (id: string) => updateDoc(ref('deliveries', id), { status: 'revoked', updated_at: serverTimestamp() })

/** Regenerar = revocar el enlace anterior y crear otro. El anterior deja de abrir. */
export async function regenerateDelivery(actor: UserProfile, old: Delivery, lot: Lot | null): Promise<Delivery> {
  if (old.status === 'active') await revokeDelivery(old.delivery_id)
  return createDelivery(actor, { uid: old.rater_uid, code: old.rater_code }, old.campaign_id, lot)
}
