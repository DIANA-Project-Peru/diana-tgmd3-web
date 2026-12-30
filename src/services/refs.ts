import { collection, doc, getDoc, getDocs, query, serverTimestamp, where, type DocumentReference, type QueryConstraint, type Transaction, type WriteBatch } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import type { AuditType, UserProfile } from '../domain/model.ts'
import { withTimeout } from '../state/timeout.ts'

export type CollectionName = 'users' | 'campaigns' | 'cases' | 'rosters' | 'assignments' | 'evaluations' | 'adjudications' | 'audit_events'
  | 'lots' | 'materials' | 'material_segmentations' | 'drive_links' | 'drive_grants' | 'access_jobs' | 'deliveries' | 'releases' | 'local_reports' | 'reviews'
export const ref = (name: CollectionName, id: string): DocumentReference => doc(db, name, id)

const ONE_MS = 20_000
const LIST_MS = 45_000

export async function getOne<T>(name: CollectionName, id: string): Promise<T | null> {
  const snap = await withTimeout(getDoc(ref(name, id)), ONE_MS)
  return snap.exists() ? (snap.data() as T) : null
}

export async function list<T>(name: CollectionName, ...constraints: QueryConstraint[]): Promise<T[]> {
  return (await withTimeout(getDocs(query(collection(db, name), ...constraints)), LIST_MS)).docs.map((d) => d.data() as T)
}

export const eq = (field: string, value: string) => where(field, '==', value)

/** Añade al lote el evento de auditoría que exigen las reglas y devuelve su id. */
export function audit(batch: WriteBatch | Transaction, actor: UserProfile, type: AuditType, target: DocumentReference, campaignId: string | null, detail = ''): string {
  const event = doc(collection(db, 'audit_events'))
  ;(batch as WriteBatch).set(event, {
    type, target: target.path, campaign_id: campaignId, actor_uid: actor.uid, actor_role: actor.role, at: serverTimestamp(), detail,
  })
  return event.id
}
