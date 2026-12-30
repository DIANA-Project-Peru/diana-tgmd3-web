import { setTimeout as pause } from 'node:timers/promises'
import { assignmentIdFor } from '../../src/domain/model.ts'
import type { Assignment, Case, UserProfile } from '../../src/domain/model.ts'
import { grantIdFor, materialIdFor } from '../../src/domain/distribution/types.ts'
import type { AccessJob, AccessOp, DriveGrant, DriveLink, Material } from '../../src/domain/distribution/types.ts'
import { validId } from './api.ts'
import type { Context } from './api.ts'
import { Conflict } from './firestore.ts'

export class Retry extends Error {}
class Permanent extends Error {}
const rates = ['rateLimitExceeded', 'userRateLimitExceeded', 'sharingRateLimitExceeded']
async function drive(ctx: Context, file: string, suffix: string, method = 'GET', body?: object, allowMissing = false) {
  if (!validId(file)) throw new Permanent()
  const base = ctx.env.GOOGLE_API_BASE ?? 'https://www.googleapis.com'
  const url = new URL(base.replace(/\/$/, '') + '/drive/v3/files/' + file + suffix)
  url.searchParams.set('supportsAllDrives', 'true')
  for (let attempt = 0; ; attempt++) {
    if (ctx.now() >= ctx.deadline) throw new Retry()
    const token = await ctx.token()
    const r = await ctx
      .fetch(url.href, {
        method,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Math.max(1, Math.min(5000, ctx.deadline - ctx.now()))),
      })
      .catch(() => {
        throw new Retry()
      })
    if (allowMissing && r.status === 404) return null
    if (r.ok) return method === 'DELETE' ? true : await r.json()
    const data = await r.json().catch(() => null)
    if (!(
      r.status >= 500 ||
      r.status === 429 ||
      (r.status === 403 && data?.error?.errors?.some((e: { reason: string }) => rates.includes(e.reason)))
    ))
      throw new Permanent()
    const delay = 200 * 2 ** attempt
    if (attempt >= 3 || ctx.now() + delay >= ctx.deadline) throw new Retry()
    await pause(delay)
  }
}
export async function checkFile(ctx: Context, id: string, size: number) {
  const meta = await drive(ctx, id, '?fields=id,name,size,trashed,parents')
  if (
    meta.trashed ||
    meta.id !== id ||
    Number(meta.size) !== size ||
    (ctx.env.DRIVE_FOLDER_ID && !meta.parents?.includes(ctx.env.DRIVE_FOLDER_ID))
  )
    throw new Permanent()
}

interface Permission {
  id: string
  emailAddress?: string
  type: string
  role: string
}
async function find(ctx: Context, op: AccessOp) {
  let page = ''
  do {
    const cursor = page ? '&pageToken=' + encodeURIComponent(page) : ''
    const result = await drive(
      ctx,
      op.file_id,
      '/permissions?fields=nextPageToken,permissions(id,emailAddress,role,type)&pageSize=100' + cursor,
    )
    const match = (result.permissions as Permission[]).find(
      (p) => p.type === 'user' && p.emailAddress?.toLowerCase() === op.google_email.toLowerCase(),
    )
    if (match) return match
    page = result.nextPageToken
  } while (page)
}

// A short-lived job reserves a file across workers, including direct downloads.
// Its version fences cleanup if another worker has recovered an expired lease.
async function reserve(ctx: Context, file: string) {
  const job_id = 'file_' + file
  const path = `access_jobs/${job_id}` as const
  for (let attempt = 0; attempt < 8 && ctx.now() < ctx.deadline; attempt++) {
    const prev = await ctx.db.get<AccessJob>(path)
    const time = ctx.now(),
      iso = new Date(time).toISOString()
    if (!prev || Date.parse(prev.data.lease_until) <= time) {
      const data: AccessJob = {
        job_id,
        scope: { campaign_id: null, uid: null },
        state: 'running',
        lease_until: new Date(time + 55000).toISOString(),
        created_by: ctx.user.uid,
        created_at: iso,
        updated_at: iso,
        ops: [],
        next: 0,
        applied: 0,
        failed: 0,
        errors: [],
      }
      try {
        const version = await ctx.db.commit([{ path, version: prev?.version ?? false, data }])
        return () => ctx.db.commit([{ path, version }])
      } catch (e) {
        if (!(e instanceof Conflict)) throw e
      }
    }
    await pause(150)
  }
  throw new Retry()
}
// The plan or download request may have waited behind other operations.
// Re-read the link and a current authorization under a transaction before
// changing Drive, so a concurrent unlink also sees the resulting grant.
async function authorized(ctx: Context, op: AccessOp, transaction: string) {
  const { uid, google_email, material_id, kind, file_id } = op
  const docs = await ctx.db.batchGet<UserProfile | DriveLink | Material>(
    ['users/' + uid, 'drive_links/' + uid, 'materials/' + material_id],
    transaction,
  )
  const user = docs.get('users/' + uid) as UserProfile | undefined
  const link = docs.get('drive_links/' + uid) as DriveLink | undefined
  const m = docs.get('materials/' + material_id) as Material | undefined
  if (
    user?.status !== 'active' ||
    user.uid !== uid ||
    link?.state !== 'linked' ||
    link.uid !== uid ||
    link.google_email.toLowerCase() !== google_email.toLowerCase() ||
    !m?.drive_video_id ||
    !m.drive_csv_id ||
    m[`drive_${kind}_id`] !== file_id ||
    m.validation !== 'valid'
  )
    return false
  for (const reason of op.reasons) {
    const review = reason.startsWith('review:')
    if (user.role !== (review ? 'adjudicator' : 'rater')) continue
    const id = review ? reason.slice(7) : reason.slice(11, -(uid.length + 2))
    if (!validId(id)) continue
    const assignment = assignmentIdFor(id, uid)
    const rows = await ctx.db.batchGet<Assignment | Case>(['cases/' + id, 'assignments/' + assignment], transaction)
    const c = rows.get('cases/' + id) as Case | undefined
    const a = rows.get('assignments/' + assignment) as Assignment | undefined
    if (
      c?.status !== 'active' ||
      c.case_id !== id ||
      materialIdFor(c.video_id, c.video_sha256, c.csv_sha256) !== material_id
    )
      continue
    if (
      review
        ? !a
        : reason === 'assignment:' + assignment && a?.case_id === id && a.rater_uid === uid && a.status !== 'withdrawn'
    )
      return true
  }
  return false
}

async function stillNeeded({ db }: Context, grant: DriveGrant, transaction: string) {
  const { uid, file_id, google_email } = grant
  const docs = await db.batchGet<UserProfile | DriveLink>(['users/' + uid, 'drive_links/' + uid], transaction)
  const user = docs.get('users/' + uid) as UserProfile | undefined
  const link = docs.get('drive_links/' + uid) as DriveLink | undefined
  if (user?.status !== 'active' || user.uid !== uid || link?.state !== 'linked' ||
      link.uid !== uid || link.google_email.toLowerCase() !== google_email.toLowerCase()) return false

  if (user.role === 'adjudicator') {
    for (const reason of grant.reasons) {
      if (!reason.startsWith('review:')) continue
      const id = reason.slice(7)
      if (!validId(id)) continue
      const own = 'assignments/' + assignmentIdFor(id, uid)
      const rows = await db.batchGet<Case | Assignment>(['cases/' + id, own], transaction)
      if (rows.get('cases/' + id)?.status === 'active' && !rows.has(own)) return true
    }
    return false
  }
  if (user.role !== 'rater') return false
  const rows = await db.query<Assignment>('assignments', transaction, {
    where: { fieldFilter: { field: { fieldPath: 'rater_uid' }, op: 'EQUAL', value: { stringValue: uid } } },
    select: ['status', 'video_id', 'video_sha256', 'csv_sha256'],
  })
  const paths = rows.flatMap(({ data: a }) => a.status === 'withdrawn' ? [] :
    ['materials/' + materialIdFor(a.video_id, a.video_sha256, a.csv_sha256)])
  const materials = await db.batchGet<Material>(paths, transaction)
  return [...materials.values()].some((m) => m.drive_video_id === file_id || m.drive_csv_id === file_id)
}

const grantError = 'No se pudo conceder el acceso.'
const revokeError = 'No se pudo confirmar el retiro del acceso.'
export async function apply(ctx: Context, op: AccessOp) {
  if (!validId(op.file_id)) return grantError
  const release = await reserve(ctx, op.file_id)
  let transaction: string | undefined
  try {
    const { uid, file_id, google_email, material_id, video_id, kind } = op
    const grant_id = grantIdFor(uid, file_id)
    const path = `drive_grants/${grant_id}` as const
    const record = await ctx.db.get<DriveGrant>(path)
    const old = record?.data
    if (old && (old.uid !== uid || old.file_id !== file_id || old.grant_id !== grant_id)) return grantError
    const same = old?.google_email.toLowerCase() === google_email.toLowerCase()
    async function save(state: DriveGrant['state'], permission_id: string | null, error = '') {
      const reasons = [...new Set([...(same ? old!.reasons : []), ...op.reasons])]
      const data: DriveGrant = {
        grant_id,
        uid,
        file_id,
        google_email,
        material_id,
        video_id,
        kind,
        reasons,
        state,
        permission_id,
        error,
        updated_at: new Date(ctx.now()).toISOString(),
      }
      await ctx.db.commit([{ path, data, version: record?.version ?? false }], transaction)
      transaction = undefined
      return error
    }
    if (op.action === 'revoke') {
      if (!old || !same || old.state === 'external' || old.state === 'revoked') return ''
      transaction = await ctx.db.begin()
      if (await stillNeeded(ctx, old, transaction)) return ''
      const id = old.permission_id
      if (!id || !validId(id)) return await save('pending_revoke', id, revokeError)
      const suffix = '/permissions/' + id
      try {
        await drive(ctx, file_id, suffix, 'DELETE', undefined, true)
        if ((await drive(ctx, file_id, suffix, 'GET', undefined, true)) === null) return await save('revoked', id)
      } catch (e) {
        if (e instanceof Retry) await save('pending_revoke', id, revokeError)
        if (!(e instanceof Permanent)) throw e
      }
      return await save('pending_revoke', id, revokeError)
    }
    // Do not overwrite the only copy of an unconfirmed previous permission.
    if (old && !same && old.permission_id && !['external', 'revoked'].includes(old.state)) return revokeError
    transaction = await ctx.db.begin()
    if (!(await authorized(ctx, op, transaction))) return grantError
    try {
      const existing = await find(ctx, op)
      if (existing) {
        const owned = same && old?.permission_id === existing.id && !['external', 'revoked'].includes(old.state)
        return await save(owned ? 'active' : 'external', owned ? existing.id : null)
      }
      const created = await drive(ctx, file_id, '/permissions?sendNotificationEmail=false&fields=id', 'POST', {
        type: 'user',
        role: 'reader',
        emailAddress: google_email,
      })
      if (!validId(created.id)) throw new Permanent()
      return await save('active', created.id)
    } catch (err) {
      if (!(err instanceof Permanent)) throw err
      if (same && old?.state === 'external') return grantError
      return await save('error', same && old?.state !== 'revoked' ? (old?.permission_id ?? null) : null, grantError)
    }
  } finally {
    if (transaction) await ctx.db.rollback(transaction).catch(() => {})
    await release()
  }
}
