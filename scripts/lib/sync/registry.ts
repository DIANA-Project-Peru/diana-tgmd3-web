import { encode, decode } from '../../../netlify/lib/firestore.ts'
import { initialSelection, pendingSkills } from '../../../src/domain/cases/selection.ts'
import { CATALOG_VERSION } from '../../../src/domain/tgmd3/catalog.ts'
import type { Material, MaterialSegmentationDoc } from '../../../src/domain/distribution/types.ts'
import type { connect } from './auth.ts'
import { type Pair, Problem } from './source.ts'

type Connection = NonNullable<Awaited<ReturnType<typeof connect>>>
interface Row {
  document?: { fields: ReturnType<typeof encode>; updateTime: string }
}

export async function registry(db: Connection, pair: Pair, version: boolean) {
  const { id: video_id, material: material_id, files: [video, csv], segmentation } = pair
  // These are the only free-form fields retained by the CSV adapter.
  // Reject paths and free text before transferring a pair for registration.
  const codes = [segmentation.revision, ...segmentation.segments.flatMap(s => [s.proposal_id, s.reason])]
  if (codes.some(code => !/^[A-Za-z0-9_.:+-]*$/.test(code)))
    throw new Problem('La segmentación contiene texto libre en campos de código.')
  const rows: Row[] = await db.call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'materials' }],
      where: { fieldFilter: { field: { fieldPath: 'video_id' }, op: 'EQUAL', value: { stringValue: video_id } } },
    },
  })
  const materials = rows.flatMap(({ document }) => document ?
    [{ data: decode(document.fields) as unknown as Material, time: document.updateTime }] : [])
  const existing = materials.find(m => m.data.material_id === material_id)
  const previous = materials.filter(m => m.data.status === 'current' && m.data.material_id !== material_id)
  if (existing && (existing.data.video_sha256 !== video.sha256 || existing.data.csv_sha256 !== csv.sha256))
    throw new Problem('Colisión de identificadores de material.')
  if (existing?.data.status === 'superseded') throw new Problem('La versión ya fue sustituida.')
  const blocked = previous.length > 0 && !version
  function write(path: string, data: object, time?: string) {
    const timestamps = time ? ['updated_at'] : ['created_at', 'updated_at']
    return {
      update: { name: db.root + '/' + path, fields: encode(data) },
      currentDocument: time ? { updateTime: time } : { exists: false },
      updateMask: time ? { fieldPaths: [...Object.keys(data), 'updated_at'] } : undefined,
      updateTransforms: timestamps.map(fieldPath => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })),
    }
  }
  async function save(ids: (string | null)[], verified: boolean) {
    if (blocked) throw new Problem('Se requiere --new-version.')
    const patch = {
      drive_video_id: ids[0], drive_csv_id: ids[1], checked_at: new Date().toISOString(),
      validation: 'valid' as const, issues: pair.issues,
      sync_state: verified ? 'synced' as const : 'error' as const,
      sync_error: verified ? '' : 'No se pudo verificar el material en Drive.',
    }
    const path = 'materials/' + material_id
    const writes = []
    if (existing) {
      writes.push(write(path, patch, existing.time))
    } else {
      const common = { material_id, video_id, created_by: db.uid }
      const material: Material = {
        ...common, ...patch, status: 'current', superseded_by: null,
        video_sha256: video.sha256, csv_sha256: csv.sha256, video_size: video.size, csv_size: csv.size,
        segments: segmentation.segments.length, segmentation_revision: segmentation.revision,
        pending_skills: pendingSkills(initialSelection(segmentation.segments, CATALOG_VERSION)).length,
      }
      const detail: MaterialSegmentationDoc = { ...common, segmentation }
      writes.push(write(path, material), write('material_segmentations/' + material_id, detail))
    }
    if (verified && version) {
      for (const old of previous) writes.push(write('materials/' + old.data.material_id,
        { status: 'superseded', superseded_by: material_id }, old.time))
    }
    await db.call(':commit', { writes })
  }
  return { blocked, action: existing ? 'actualizar' : 'crear', save }
}
