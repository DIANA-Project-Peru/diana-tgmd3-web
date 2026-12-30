import { assignmentIdFor, ID_PATTERN } from '../../src/domain/model.ts'
import type { Assignment, Case } from '../../src/domain/model.ts'
import { materialIdFor, MAX_DOWNLOAD_BATCH } from '../../src/domain/distribution/types.ts'
import type {
  DownloadAccessRequest,
  DownloadAccessResponse,
  DownloadItem,
  Material,
} from '../../src/domain/distribution/types.ts'
import { endpoint, Failure, validId } from './api.ts'
import type { Context, Deps } from './api.ts'
import { apply, checkFile } from './drive.ts'
import { linked } from './links.ts'

async function item(ctx: Context, case_id: string, google_email: string): Promise<DownloadItem> {
  const {
    db,
    user: { uid, role, code },
  } = ctx
  const fail = (error: string): DownloadItem => ({ case_id, video_id: '', ok: false, error, video: null, csv: null })
  try {
    if (ctx.now() >= ctx.deadline) throw Error()
    const id = assignmentIdFor(case_id, uid)
    const docs = await db.batchGet<Assignment | Case>(['cases/' + case_id, 'assignments/' + id])
    const a = docs.get('assignments/' + id) as Assignment | undefined
    const c = docs.get('cases/' + case_id) as Case | undefined
    if (role === 'rater' && (!a || a.rater_uid !== uid || a.case_id !== case_id || a.status === 'withdrawn'))
      return fail('No tiene asignado este participante.')
    if (role === 'adjudicator' && a) return fail('No puede revisar este participante.')
    if (c?.status !== 'active' || c.case_id !== case_id || !ID_PATTERN.test(c.video_id))
      return fail('El participante no está disponible.')
    const material_id = materialIdFor(c.video_id, c.video_sha256, c.csv_sha256)
    const m = (await db.get<Material>('materials/' + material_id))?.data
    if (
      m?.validation !== 'valid' ||
      m.video_id !== c.video_id ||
      m.video_sha256 !== c.video_sha256 ||
      m.csv_sha256 !== c.csv_sha256 ||
      !validId(m.drive_video_id) ||
      !validId(m.drive_csv_id)
    )
      return fail('El material no está disponible.')
    const { video_id, drive_video_id, drive_csv_id } = m
    await checkFile(ctx, drive_video_id, m.video_size)
    await checkFile(ctx, drive_csv_id, m.csv_size)
    const reasons = [role === 'rater' ? 'assignment:' + id : 'review:' + case_id]
    for (const kind of ['video', 'csv'] as const) {
      const file_id = kind === 'video' ? drive_video_id : drive_csv_id
      const error = await apply(ctx, {
        action: 'grant',
        uid,
        user_code: code,
        google_email,
        file_id,
        material_id,
        video_id,
        kind,
        reasons,
      })
      if (error) return fail(error)
    }
    return {
      case_id,
      video_id,
      ok: true,
      error: '',
      video: { file_id: drive_video_id, name: video_id + '.mp4', size: m.video_size, sha256: m.video_sha256 },
      csv: { file_id: drive_csv_id, name: video_id + '.csv', size: m.csv_size, sha256: m.csv_sha256 },
    }
  } catch {
    return fail('No se pudo preparar el material. Inténtelo de nuevo.')
  }
}
export const createDownloadAccessHandler = (deps: Deps) =>
  endpoint<DownloadAccessRequest, DownloadAccessResponse>(deps, ['rater', 'adjudicator'], async (ctx, { case_ids }) => {
    if (
      !Array.isArray(case_ids) ||
      !case_ids.length ||
      case_ids.length > MAX_DOWNLOAD_BATCH ||
      !case_ids.every(validId)
    )
      throw new Failure()
    const link = await linked(ctx)
    if (!link) throw new Failure(422, 'not_linked')
    const ids = [...new Set(case_ids)]
    const items: DownloadItem[] = []
    let next = 0
    async function worker() {
      while (next < ids.length) {
        const i = next++
        items[i] = await item(ctx, ids[i], link!.google_email)
      }
    }
    await Promise.all(Array.from({ length: Math.min(ids.length, 4) }, worker))
    return { ok: true, ...link, items }
  })
