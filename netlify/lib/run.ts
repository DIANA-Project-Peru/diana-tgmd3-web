import type { AccessJob, AccessRunRequest, AccessRunResponse } from '../../src/domain/distribution/types.ts'
import { endpoint, Failure, validId } from './api.ts'
import type { Deps } from './api.ts'
import { apply, Retry } from './drive.ts'

function result({ state, next, ops, applied, failed, errors }: AccessJob): AccessRunResponse {
  return { ok: true, state, next, total: ops.length, applied, failed, errors }
}
export const createAccessRunHandler = (deps: Deps) =>
  endpoint<AccessRunRequest, AccessRunResponse>(deps, ['admin'], async (ctx, { job_id }) => {
    if (!validId(job_id) || job_id.startsWith('file_')) throw new Failure()
    const { db, now, deadline } = ctx
    const path = `access_jobs/${job_id}` as const
    const doc = await db.get<AccessJob>(path)
    if (!doc) throw new Failure(404, 'invalid', 'No se encontró el trabajo.')
    const job = doc.data
    if (job.state === 'done' || job.state === 'failed') return result(job)
    if (Date.parse(job.lease_until) > now()) throw new Failure(409, 'conflict')
    const version = await db.commit([
      {
        path,
        patch: true,
        version: doc.version,
        data: {
          state: 'running',
          lease_until: new Date(now() + 55000).toISOString(),
          updated_at: new Date(now()).toISOString(),
        },
      },
    ])
    try {
      const end = Math.min(job.next + 60, job.ops.length)
      for (; job.next < end && now() < deadline; job.next++) {
        const op = job.ops[job.next]
        const message = await apply(ctx, op)
        if (message) {
          job.errors.push({ index: job.next, message })
          job.failed++
        } else job.applied++
      }
    } catch (err) {
      if (!(err instanceof Retry)) throw err
    } finally {
      job.state = job.next === job.ops.length ? 'done' : 'running'
      const { state, next, applied, failed, errors } = job
      await db.commit([
        {
          path,
          patch: true,
          version,
          data: { state, next, applied, failed, errors, lease_until: '', updated_at: new Date(now()).toISOString() },
        },
      ])
    }
    return result(job)
  })
