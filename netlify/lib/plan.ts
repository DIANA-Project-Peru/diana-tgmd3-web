import { assignmentIdFor } from '../../src/domain/model.ts'
import { randomUUID } from 'node:crypto'
import type { Case, Assignment, UserProfile } from '../../src/domain/model.ts'
import { grantIdFor, materialOf } from '../../src/domain/distribution/types.ts'
import type {
  AccessJob,
  AccessOp,
  AccessPlanRequest,
  AccessPlanResponse,
  DriveGrant,
  DriveLink,
  Material,
} from '../../src/domain/distribution/types.ts'
import { endpoint, Failure, validId } from './api.ts'
import type { Context, Deps } from './api.ts'

interface Inventory {
  users: UserProfile[]
  cases: Case[]
  assignments: Assignment[]
  materials: Material[]
  links: DriveLink[]
  grants: DriveGrant[]
}
export function plan(input: Inventory, scope: AccessPlanRequest = {}) {
  const users = new Map(input.users.map((u) => [u.uid, u]))
  const cases = new Map(input.cases.map((c) => [c.case_id, c]))
  const assignments = new Map(input.assignments.map((a) => [a.assignment_id, a]))
  const materials = new Map(input.materials.map((m) => [m.material_id, m]))
  const links = new Map(input.links.filter((l) => l.state === 'linked').map((l) => [l.uid, l.google_email]))
  const desired = new Map<string, AccessOp>()
  const missing = new Set<string>(),
    unlinked = new Set<string>()
  const inScope = (uid: string, campaign?: string) =>
    (!scope.uid || scope.uid === uid) && (!scope.campaign_id || scope.campaign_id === campaign)
  function want(uid: string, c: Case, reason: string, review?: DriveGrant) {
    const user = users.get(uid)
    if (user?.status !== 'active' || user.role !== (review ? 'adjudicator' : 'rater') || c.status !== 'active') return
    const google_email = links.get(uid)
    const included = inScope(uid, c.campaign_id)
    if (!google_email && included) unlinked.add(user.code)
    const m = materialOf(materials, c)
    if (!review && (!m?.drive_video_id || !m.drive_csv_id)) {
      if (included) missing.add(c.video_id)
      return
    }
    if (!google_email) return
    for (const kind of ['video', 'csv'] as const) {
      if (review && kind !== review.kind) continue
      const file_id = review?.file_id ?? m![`drive_${kind}_id`]!
      const id = grantIdFor(uid, file_id)
      const op = desired.get(id) ?? {
        action: 'grant',
        uid,
        user_code: user.code,
        google_email,
        file_id,
        kind,
        video_id: c.video_id,
        material_id: review?.material_id ?? m!.material_id,
        reasons: [] as string[],
      }
      if (!op.reasons.includes(reason)) op.reasons.push(reason)
      desired.set(id, op)
    }
  }
  for (const a of input.assignments) {
    const c = cases.get(a.case_id)
    if (c && a.status !== 'withdrawn') want(a.rater_uid, c, 'assignment:' + a.assignment_id)
  }
  for (const g of input.grants) {
    for (const reason of g.reasons) {
      if (!reason.startsWith('review:')) continue
      const c = cases.get(reason.slice(7))
      if (c && !assignments.has(assignmentIdFor(c.case_id, g.uid))) want(g.uid, c, reason, g)
    }
  }
  function matches(op: AccessOp | DriveGrant) {
    return (
      inScope(op.uid) ||
      op.reasons.some((r) => {
        const campaign = r.startsWith('review:')
          ? cases.get(r.slice(7))?.campaign_id
          : assignments.get(r.slice(11))?.campaign_id
        return inScope(op.uid, campaign)
      })
    )
  }
  const ops: AccessOp[] = []
  let unchanged = 0
  const satisfied = new Set<string>()
  for (const g of input.grants) {
    const target = desired.get(g.grant_id)
    const same = target && target.google_email.toLowerCase() === g.google_email.toLowerCase()
    if (same && (g.state === 'active' || g.state === 'external')) {
      satisfied.add(g.grant_id)
      if (matches(target)) unchanged++
    } else if (!same && !['external', 'revoked'].includes(g.state) && (matches(g) || (target && matches(target)))) {
      const { uid, google_email, file_id, material_id, video_id, kind, reasons } = g
      ops.push({
        action: 'revoke',
        uid,
        user_code: users.get(uid)?.code ?? '',
        google_email,
        file_id,
        material_id,
        video_id,
        kind,
        reasons,
      })
    }
  }
  const revoke = ops.length
  for (const [id, op] of desired) if (!satisfied.has(id) && matches(op)) ops.push(op)
  return {
    desired,
    ops,
    summary: { grant: ops.length - revoke, revoke, unchanged, missing_material: [...missing], unlinked: [...unlinked] },
  }
}

export async function currentPlan({ db }: Context, scope?: AccessPlanRequest) {
  const all = async <T>(name: string, select?: (keyof T & string)[]) =>
    (await db.query<T>(name, undefined, { select })).map((d) => d.data)
  const [users, cases, assignments, materials, links, grants] = await Promise.all([
    all<UserProfile>('users', ['uid', 'code', 'role', 'status']),
    all<Case>('cases', ['case_id', 'campaign_id', 'video_id', 'video_sha256', 'csv_sha256', 'status']),
    all<Assignment>('assignments', ['assignment_id', 'case_id', 'campaign_id', 'video_id', 'rater_uid', 'status', 'video_sha256', 'csv_sha256']),
    all<Material>('materials', ['material_id', 'video_id', 'video_sha256', 'csv_sha256', 'drive_video_id', 'drive_csv_id', 'validation', 'status']),
    all<DriveLink>('drive_links'),
    all<DriveGrant>('drive_grants'),
  ])
  return plan({ users, cases, assignments, materials, links, grants }, scope)
}
export const createAccessPlanHandler = (deps: Deps) =>
  endpoint<AccessPlanRequest, AccessPlanResponse>(deps, ['admin'], async (ctx, body) => {
    const { campaign_id, uid, dry_run } = body
    if (
      (campaign_id !== undefined && !validId(campaign_id)) ||
      (uid !== undefined && !validId(uid)) ||
      (dry_run !== undefined && typeof dry_run !== 'boolean') ||
      Object.keys(body).some((k) => !['campaign_id', 'uid', 'dry_run'].includes(k))
    )
      throw new Failure()
    const { ops, summary } = await currentPlan(ctx, body)
    const job_id = dry_run ? null : randomUUID()
    if (job_id) {
      const time = new Date(ctx.now()).toISOString()
      const data: AccessJob = {
        job_id,
        created_by: ctx.user.uid,
        scope: { campaign_id: campaign_id ?? null, uid: uid ?? null },
        state: 'ready',
        ops,
        next: 0,
        applied: 0,
        failed: 0,
        errors: [],
        lease_until: '',
        created_at: time,
        updated_at: time,
      }
      await ctx.db.commit([{ path: `access_jobs/${job_id}`, data, version: false }])
    }
    return { ok: true, job_id, summary, preview: ops.slice(0, 50).map((op) => ({ ...op, google_email: '' })) }
  })
