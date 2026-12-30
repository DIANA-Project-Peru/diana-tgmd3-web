// Solo para el piloto local: publica una carpeta de este servidor en el
// simulador de Google Drive y en el catálogo de materiales de los emuladores,
// como lo haría la sincronización real. Nada sale de esta máquina: el simulador
// sirve los archivos desde el disco local en 127.0.0.1.
// Uso (lo llama pilot-local.mjs): node --import tsx scripts/local-drive.ts <carpeta>
import { encode } from '../netlify/lib/firestore.ts'
import { initialSelection, pendingSkills } from '../src/domain/cases/selection.ts'
import { CATALOG_VERSION } from '../src/domain/tgmd3/catalog.ts'
import { scan } from './lib/sync/source.ts'

const [folder, app = 'http://127.0.0.1:5173'] = process.argv.slice(2)
const DB = 'http://127.0.0.1:8180/v1/projects/demo-diana-tgmd3/databases/(default)/documents'
const errors: string[] = [], warnings: string[] = []
const pairs = await scan(folder, new Set(), errors, warnings)
const files = pairs.flatMap((p) => p.files.map((f) => ({ id: `loc_${p.id}_${f.name.endsWith('.mp4') ? 'mp4' : 'csv'}`, path: f.path, name: f.name })))
const registered = await fetch(`${app}/mock-google/mock/files`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files }) })
if (!registered.ok) throw new Error('El simulador de Google no respondió.')
const now = new Date().toISOString()
for (const p of pairs) {
  const [video, csv] = p.files
  const put = (path: string, data: object) => fetch(`${DB}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: encode(data) }) })
  await put(`materials/${p.material}`, {
    material_id: p.material, video_id: p.id, status: 'current', superseded_by: null, video_sha256: video.sha256, csv_sha256: csv.sha256,
    video_size: video.size, csv_size: csv.size, drive_video_id: `loc_${p.id}_mp4`, drive_csv_id: `loc_${p.id}_csv`,
    segments: p.segmentation.segments.length, segmentation_revision: p.segmentation.revision,
    pending_skills: pendingSkills(initialSelection(p.segmentation.segments, CATALOG_VERSION)).length,
    validation: 'valid', issues: p.issues, sync_state: 'synced', sync_error: '', checked_at: now, created_by: 'admin1', created_at: now, updated_at: now,
  })
  await put(`material_segmentations/${p.material}`, { material_id: p.material, video_id: p.id, segmentation: { ...p.segmentation }, created_by: 'admin1', created_at: now, updated_at: now })
}
console.log(`Simulador de Drive: ${pairs.length} participantes publicados desde la carpeta local${errors.length ? `; ${errors.length} con errores` : ''}.`)
for (const e of errors.slice(0, 10)) console.log(`  ${e}`)
process.exit(errors.length ? 1 : 0)
