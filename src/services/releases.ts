import { serverTimestamp, setDoc, writeBatch } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import type { UserProfile } from '../domain/model.ts'
import { localReportIdFor, type LocalReport, type Release } from '../domain/distribution/types.ts'
import { randomId } from './deliveries.ts'
import { audit, eq, list, ref } from './refs.ts'

export const listReleases = () => list<Release>('releases')
export const listMyReleases = (uid: string) => list<Release>('releases', eq('rater_uid', uid), eq('status', 'authorized'))
export const listLocalReports = () => list<LocalReport>('local_reports')
export const listMyLocalReports = (uid: string) => list<LocalReport>('local_reports', eq('uid', uid))

export interface ReleaseItem { video_id: string; video_sha256: string; csv_sha256: string; bytes: number }

/** Autoriza (no ordena) borrar copias locales. Queda en el registro de auditoría. */
export async function authorizeRelease(actor: UserProfile, input: { campaign_id: string; lot_id: string | null; rater: Pick<UserProfile, 'uid' | 'code'>; items: readonly ReleaseItem[]; note: string }): Promise<string> {
  if (input.items.length === 0) throw new Error('No hay archivos que cumplan las condiciones para liberarse.')
  const id = randomId(12)
  const batch = writeBatch(db)
  const target = ref('releases', id)
  const audit_ref = audit(batch, actor, 'release_authorized', target, input.campaign_id, `${input.rater.code} · ${input.items.length} participantes`)
  batch.set(target, {
    release_id: id, campaign_id: input.campaign_id, lot_id: input.lot_id, rater_uid: input.rater.uid, rater_code: input.rater.code,
    video_ids: input.items.map((i) => i.video_id), video_sha256: Object.fromEntries(input.items.map((i) => [i.video_id, i.video_sha256])),
    csv_sha256: Object.fromEntries(input.items.map((i) => [i.video_id, i.csv_sha256])), bytes: input.items.reduce((a, i) => a + i.bytes, 0),
    status: 'authorized', note: input.note.trim(), created_by: actor.uid, created_at: serverTimestamp(), updated_at: serverTimestamp(), audit_ref,
  })
  await batch.commit()
  return id
}

export async function revokeRelease(actor: UserProfile, r: Release, reason: string): Promise<void> {
  const batch = writeBatch(db)
  const target = ref('releases', r.release_id)
  const audit_ref = audit(batch, actor, 'release_revoked', target, r.campaign_id, reason)
  batch.update(target, { status: 'revoked', updated_at: serverTimestamp(), audit_ref })
  await batch.commit()
}

/** Lo que el evaluador declara de su equipo. `deleted_verified` solo si la aplicación comprobó el borrado. */
export const reportLocal = (uid: string, videoId: string, releaseId: string, state: LocalReport['state']) =>
  setDoc(ref('local_reports', localReportIdFor(uid, videoId)), { report_id: localReportIdFor(uid, videoId), uid, video_id: videoId, release_id: releaseId, state, at: serverTimestamp() })
