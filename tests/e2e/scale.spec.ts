// Escala y rendimiento: 1.000 participantes sintéticos, 400 asignados a un
// evaluador, y una descarga de 600 MB para comprobar que la memoria no crece con
// el tamaño del archivo. Solo cifras: no guarda datos ni capturas.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { encode } from '../../netlify/lib/firestore.ts'
import { initialSelection, requiredSlots } from '../../src/domain/cases/selection.ts'
import { materialIdFor } from '../../src/domain/distribution/types.ts'
import { caseIdFor, UNKNOWN_LATERALITY } from '../../src/domain/model.ts'
import { readSegmentation } from '../../src/domain/segmentation/index.ts'
import { CATALOG_VERSION } from '../../src/domain/tgmd3/catalog.ts'
import { reset, seed } from '../../scripts/seed-emulator.mjs'
import { makeCsv } from '../unit/fixtures.ts'
import { login, watch } from './helpers.ts'
import { SYNTHETIC } from './setup.ts'

test.describe.configure({ mode: 'serial', timeout: 240_000 })
const ROOT = 'projects/demo-diana-tgmd3/databases/(default)/documents'
const N = 1000
const ASSIGNED = 400
const log = (label: string, value: unknown) => console.log(`  [escala] ${label}: ${String(value)}`)
const id = (n: number) => `S_${String(n).padStart(4, '0')}`
const BIG = join(SYNTHETIC, 'Escala')

async function commit(writes: { path: string; data: object }[]) {
  for (let i = 0; i < writes.length; i += 400) {
    const r = await fetch(`http://127.0.0.1:8180/v1/${ROOT}:commit`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes: writes.slice(i, i + 400).map((w) => ({ update: { name: `${ROOT}/${w.path}`, fields: encode(w.data) } })) }) })
    if (!r.ok) throw new Error(await r.text())
  }
}
const sha256 = (path: string) => new Promise<string>((resolve) => { const h = createHash('sha256'); createReadStream(path).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))) })

test.beforeAll(async () => {
  await reset()
  await seed()
  const now = new Date().toISOString()
  const csv = makeCsv(id(1))
  const writes: { path: string; data: object }[] = [{ path: 'campaigns/ESC', data: { campaign_id: 'ESC', project: 'DIANA', name: 'Escala', selection_mode: 'supervisor', catalog_version: CATALOG_VERSION, status: 'active', created_by: 'admin1', created_at: now, updated_at: now } }]
  for (let n = 1; n <= N; n += 1) {
    const video = id(n)
    const seg = readSegmentation(csv.replaceAll(id(1), video), video).segmentation!
    const selection = initialSelection(seg.segments)
    const vsha = createHash('sha256').update(`v${n}`).digest('hex'), csha = createHash('sha256').update(`c${n}`).digest('hex')
    const size = 230e6 + (n % 9) * 50e6
    const c = { case_id: caseIdFor('ESC', video, 1), campaign_id: 'ESC', video_id: video, version: 1, status: 'active', superseded_by: null, video_sha256: vsha, video_size: size, csv_sha256: csha,
      segmentation_contract: seg.contract, segmentation_revision: seg.revision, fps: seg.fps, segments: seg.segments, catalog_version: CATALOG_VERSION, selection, selection_state: 'confirmed',
      selection_source: 'auto', selected_by: 'admin1', selection_delegate: null, required_slots: requiredSlots(selection), laterality: UNKNOWN_LATERALITY, started: false, created_by: 'admin1', audit_ref: null, created_at: now, updated_at: now }
    const rater = n <= ASSIGNED ? { rater1: 1 } : {}
    writes.push({ path: `cases/${c.case_id}`, data: c }, { path: `rosters/${c.case_id}`, data: { case_id: c.case_id, campaign_id: 'ESC', raters: rater, changed: n <= ASSIGNED ? 'rater1' : '', planned: 1, created_at: now, updated_at: now } })
    const mid = materialIdFor(video, vsha, csha)
    writes.push({ path: `materials/${mid}`, data: { material_id: mid, video_id: video, status: 'current', superseded_by: null, video_sha256: vsha, csv_sha256: csha, video_size: size, csv_size: 4000,
      drive_video_id: `drv_${video}_mp4`, drive_csv_id: `drv_${video}_csv`, segments: seg.segments.length, segmentation_revision: seg.revision, pending_skills: 0, validation: 'valid', issues: [], sync_state: 'synced', sync_error: '', checked_at: now, created_by: 'admin1', created_at: now, updated_at: now } })
    if (n <= ASSIGNED) writes.push({ path: `assignments/${c.case_id}__rater1`, data: { assignment_id: `${c.case_id}__rater1`, case_id: c.case_id, campaign_id: 'ESC', video_id: video, rater_uid: 'rater1', rater_code: 'E01', video_sha256: vsha, csv_sha256: csha, video_size: size, revision: 1, status: 'assigned', decided: 0, required: 100, incident: '', reopen_reason: '', created_by: 'admin1', audit_ref: null, lot_id: null, created_at: now, updated_at: now } })
  }
  await commit(writes)
})

const firestoreReads = (w: ReturnType<typeof watch>) => w.requests.filter((r) => r.url.includes(':8180/') || r.url.includes('/v1/projects/')).length
async function timed(action: () => Promise<void>) { const t = Date.now(); await action(); return Date.now() - t }

test('1.000 participantes: carga de paneles, previsualización y plan de accesos', async ({ browser }) => {
  const rater = await (await browser.newContext()).newPage()
  const w = watch(rater)
  await login(rater, 'rater1')
  const ms = await timed(async () => { await rater.goto('/evaluaciones'); await expect(rater.locator('.facts').first()).toContainText(`Asignadas${ASSIGNED}`, { timeout: 30_000 }) })
  log(`evaluador con ${ASSIGNED} asignaciones: carga (ms)`, ms)
  log('evaluador: peticiones a Firestore', firestoreReads(w))
  expect(ms).toBeLessThan(8000)
  await rater.getByRole('button', { name: /^Todas/ }).click()
  await expect(rater.locator('tbody tr')).toHaveCount(ASSIGNED)

  const admin = await (await browser.newContext()).newPage()
  const a = watch(admin)
  await login(admin, 'admin1')
  const study = await timed(async () => { await admin.goto('/estudios/ESC?ver=lotes'); await expect(admin.getByRole('heading', { name: 'Lotes de distribución' })).toBeVisible({ timeout: 30_000 }) })
  log(`estudio con ${N} participantes: carga (ms)`, study)
  await admin.getByRole('button', { name: 'Distribuir sin lote' }).click()
  const preview = await timed(async () => { await admin.getByRole('dialog').getByRole('button', { name: 'Previsualizar distribución' }).click(); await expect(admin.getByRole('dialog').getByRole('heading', { name: /Previsualización/ })).toBeVisible() })
  log(`previsualizar ${N - ASSIGNED} participantes entre 2 evaluadores (ms)`, preview)
  await expect(admin.getByRole('dialog').getByRole('heading', { name: new RegExp(`${N - ASSIGNED} participantes`) })).toBeVisible()
  await admin.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  const before = firestoreReads(a)
  const board = await timed(async () => { await admin.goto('/distribucion'); await expect(admin.getByRole('heading', { name: 'Material por persona y lote' })).toBeVisible({ timeout: 30_000 }) })
  log(`distribución con ${N} materiales: carga (ms)`, board)
  log('distribución: peticiones a Firestore', firestoreReads(a) - before)
  expect(board).toBeLessThan(10_000)
  await admin.getByRole('button', { name: 'Actualizar accesos' }).first().click()
  const plan = await timed(async () => { await admin.getByRole('dialog').getByRole('button', { name: 'Previsualizar cambios' }).click(); await expect(admin.getByRole('dialog').locator('.facts')).toBeVisible({ timeout: 60_000 }) })
  log(`plan de accesos con ${N} casos (ms)`, plan)
  await expect(admin.getByRole('dialog').locator('.facts')).toContainText('Sin cuenta de Google1')
  expect(plan).toBeLessThan(30_000)
})

test('descarga de 600 MB: la memoria del navegador no crece con el archivo', async () => {
  mkdirSync(BIG, { recursive: true })
  const mp4 = join(BIG, 'G_0001.mp4'), csv = join(BIG, 'G_0001.csv')
  execFileSync('sh', ['-c', `head -c 629145600 /dev/urandom > ${mp4}`])
  writeFileSync(csv, makeCsv('G_0001'))
  const [vsha, csha] = [await sha256(mp4), await sha256(csv)]
  const now = new Date().toISOString()
  const seg = readSegmentation(makeCsv('G_0001'), 'G_0001').segmentation!
  const selection = initialSelection(seg.segments)
  const caseId = caseIdFor('ESC', 'G_0001', 1)
  const mid = materialIdFor('G_0001', vsha, csha)
  await fetch('http://127.0.0.1:4174/mock-google/mock/files', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: [{ id: 'drv_G_mp4', path: mp4, name: 'G_0001.mp4' }, { id: 'drv_G_csv', path: csv, name: 'G_0001.csv' }] }) })
  await commit([
    { path: `cases/${caseId}`, data: { case_id: caseId, campaign_id: 'ESC', video_id: 'G_0001', version: 1, status: 'active', superseded_by: null, video_sha256: vsha, video_size: 629145600, csv_sha256: csha, segmentation_contract: seg.contract, segmentation_revision: seg.revision, fps: seg.fps, segments: seg.segments, catalog_version: CATALOG_VERSION, selection, selection_state: 'confirmed', selection_source: 'auto', selected_by: 'admin1', selection_delegate: null, required_slots: requiredSlots(selection), laterality: UNKNOWN_LATERALITY, started: false, created_by: 'admin1', audit_ref: null, created_at: now, updated_at: now } },
    { path: `materials/${mid}`, data: { material_id: mid, video_id: 'G_0001', status: 'current', superseded_by: null, video_sha256: vsha, csv_sha256: csha, video_size: 629145600, csv_size: Buffer.byteLength(makeCsv('G_0001')), drive_video_id: 'drv_G_mp4', drive_csv_id: 'drv_G_csv', segments: seg.segments.length, segmentation_revision: seg.revision, pending_skills: 0, validation: 'valid', issues: [], sync_state: 'synced', sync_error: '', checked_at: now, created_by: 'admin1', created_at: now, updated_at: now } },
    { path: `assignments/${caseId}__rater2`, data: { assignment_id: `${caseId}__rater2`, case_id: caseId, campaign_id: 'ESC', video_id: 'G_0001', rater_uid: 'rater2', rater_code: 'E02', video_sha256: vsha, csv_sha256: csha, video_size: 629145600, revision: 1, status: 'assigned', decided: 0, required: 100, incident: '', reopen_reason: '', created_by: 'admin1', audit_ref: null, created_at: now, updated_at: now } },
  ])
  // Perfil persistente: como el navegador de un evaluador, OPFS escribe en disco.
  // (En un contexto de incógnito Chrome guarda OPFS en memoria y falsearía la medida.)
  const profile = mkdtempSync(join(tmpdir(), 'diana-perfil-'))
  const context = await chromium.launchPersistentContext(profile, { baseURL: 'http://127.0.0.1:4174', channel: 'chromium' })
  await context.addInitScript(() => { (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('DIANA', { create: true }) })
  const page = context.pages()[0] ?? await context.newPage()
  await login(page, 'rater2')
  await page.getByRole('button', { name: 'Vincular cuenta de Google' }).click()
  await page.getByRole('button', { name: 'Elegir carpeta DIANA' }).click()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  const heap = async () => ((await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize')!.value / 1e6)
  // Memoria residente de los procesos del navegador de esta prueba (todas sus pestañas y workers).
  const rss = () => execFileSync('ps', ['-eo', 'rss,args']).toString().split('\n').filter((l) => l.includes(profile)).reduce((s, l) => s + Number(l.trim().split(/\s+/)[0] || 0), 0) / 1024
  const base = { heap: await heap(), rss: rss() }
  let peak = { ...base }
  const start = Date.now()
  await page.getByRole('button', { name: /Descargar próximos 1/ }).click()
  const row = page.getByRole('row', { name: /G_0001/ })
  while (!(await row.innerText()).includes('Verificado')) {
    peak = { heap: Math.max(peak.heap, await heap()), rss: Math.max(peak.rss, rss()) }
    if (Date.now() - start > 180_000) throw new Error('La descarga no terminó')
    await page.waitForTimeout(400)
  }
  const seconds = (Date.now() - start) / 1000
  log('descarga de 600 MB con verificación SHA-256 (s)', seconds.toFixed(1))
  log('montón JS de la página: base → pico (MB)', `${base.heap.toFixed(0)} → ${peak.heap.toFixed(0)}`)
  log('memoria residente del navegador: base → pico (MB)', `${base.rss.toFixed(0)} → ${peak.rss.toFixed(0)}`)
  expect(peak.heap - base.heap).toBeLessThan(100)
  expect(peak.rss - base.rss).toBeLessThan(400)
  const size = await page.evaluate(async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('DIANA')).getFileHandle('G_0001.mp4')).getFile()).size)
  expect(size).toBe(629145600)
  await context.close()
  rmSync(profile, { recursive: true, force: true })
})
