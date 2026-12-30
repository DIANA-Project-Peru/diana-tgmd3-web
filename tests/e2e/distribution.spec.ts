// Cuarta iteración: catálogo de materiales, lotes, distribución, accesos de
// Google Drive (simulados), descargas a la carpeta del evaluador, enlaces
// personales, liberación de espacio y revisión individual. Todo es sintético y
// local: emuladores de Firebase y el simulador de Google de scripts/mock-google.mjs.
// El selector nativo de carpetas no se puede automatizar: se sustituye por una
// carpeta del sistema de archivos privado del navegador (OPFS), que ofrece la
// misma API de escritura y borrado.
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
const SHOTS = process.env.DIANA_SHOTS ?? ''
const SIZES = [[1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [820, 1180]] as const
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { encode } from '../../netlify/lib/firestore.ts'
import { initialSelection, pendingSkills } from '../../src/domain/cases/selection.ts'
import { materialIdFor } from '../../src/domain/distribution/types.ts'
import { readSegmentation } from '../../src/domain/segmentation/index.ts'
import { reset, seed } from '../../scripts/seed-emulator.mjs'
import { makeCsv } from '../unit/fixtures.ts'
import { accessible, login, saved, watch } from './helpers.ts'
import { SYNTHETIC } from './setup.ts'

test.describe.configure({ mode: 'serial' })
const DB = 'http://127.0.0.1:8180/v1/projects/demo-diana-tgmd3/databases/(default)/documents'
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }
const MOCK = 'http://127.0.0.1:4174/mock-google'
const FOLDER = join(SYNTHETIC, 'Distribucion')
const IDS = ['P_01', 'P_02', 'P_03', 'P_04', 'P_05', 'P_06']
const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
const all: ReturnType<typeof watch>[] = []

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${DB}/${path}`, { ...init, headers: OWNER })
  if (!r.ok && r.status !== 404) throw new Error(`${r.status} ${await r.text()}`)
  return r.status === 404 ? null : r.json()
}
const fields = (doc: { fields?: Record<string, Record<string, unknown>> } | null) => Object.fromEntries(Object.entries(doc?.fields ?? {}).map(([k, v]) => [k, Object.values(v)[0]]))
async function list(collection: string) {
  const out: Record<string, unknown>[] = []
  let token = ''
  do {
    const page = await rest(`${collection}?pageSize=300${token ? `&pageToken=${token}` : ''}`) as { documents?: { fields: Record<string, Record<string, unknown>> }[]; nextPageToken?: string }
    out.push(...(page?.documents ?? []).map(fields))
    token = page?.nextPageToken ?? ''
  } while (token)
  return out
}
const mockState = async () => (await (await fetch(`${MOCK}/mock/state`)).json()) as { permissions: Record<string, { emailAddress: string }[]>; counters: Record<string, number> }
const mock = (path: string, body: unknown) => fetch(`${MOCK}/mock/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** Registra un par en el simulador de Drive y en el catálogo, como lo haría la sincronización. */
async function publish(id: string, override: { video_sha256?: string } = {}) {
  const mp4 = join(FOLDER, `${id}.mp4`), csv = join(FOLDER, `${id}.csv`)
  const [vsha, csha] = [override.video_sha256 ?? sha(mp4), sha(csv)]
  const parsed = readSegmentation(readFileSync(csv, 'utf8'), id)
  const segmentation = parsed.segmentation!
  const material_id = materialIdFor(id, vsha, csha)
  const files = [{ id: `drv_${id}_mp4`, path: mp4, name: `${id}.mp4` }, { id: `drv_${id}_csv`, path: csv, name: `${id}.csv` }]
  expect((await mock('files', { files })).ok).toBe(true)
  const now = new Date().toISOString()
  await rest(`materials/${material_id}`, { method: 'PATCH', body: JSON.stringify({ fields: encode({
    material_id, video_id: id, status: 'current', superseded_by: null, video_sha256: vsha, csv_sha256: csha, video_size: statSync(mp4).size, csv_size: statSync(csv).size,
    drive_video_id: files[0].id, drive_csv_id: files[1].id, segments: segmentation.segments.length, segmentation_revision: segmentation.revision,
    pending_skills: pendingSkills(initialSelection(segmentation.segments)).length, validation: 'valid', issues: [], sync_state: 'synced', sync_error: '', checked_at: now,
    created_by: 'admin1', created_at: now, updated_at: now,
  }) }) })
  await rest(`material_segmentations/${material_id}`, { method: 'PATCH', body: JSON.stringify({ fields: encode({ material_id, video_id: id, segmentation: { ...segmentation }, created_by: 'admin1', created_at: now, updated_at: now }) }) })
}

/**
 * Contexto con la carpeta DIANA en OPFS y portapapeles. Se reutiliza por usuario,
 * como el navegador de su equipo. `noFolderApi` simula Firefox o Safari.
 */
const pages = new Map<string, Page>()
async function session(browser: Browser, user: string, options: { noFolderApi?: boolean } = {}): Promise<Page> {
  const key = `${user}|${options.noFolderApi ?? false}`
  const known = pages.get(key)
  if (known && !known.isClosed()) { await known.goto('/'); return known }
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })
  await context.addInitScript((noApi) => {
    const w = window as unknown as { showDirectoryPicker?: unknown }
    if (noApi) delete w.showDirectoryPicker
    else w.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('DIANA', { create: true })
  }, options.noFolderApi ?? false)
  const page = await context.newPage()
  all.push(watch(page))
  page.on('dialog', (d) => void d.accept())
  await login(page, user)
  pages.set(key, page)
  return page
}
const local = (page: Page) => page.evaluate(async () => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('DIANA', { create: true })
  const out: Record<string, number> = {}
  for await (const [name, handle] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }).entries()) out[name] = (await handle.getFile()).size
  return out
})
const row = (page: Page, id: string) => page.getByRole('row', { name: new RegExp(id) })
async function linkAndChoose(page: Page) {
  await page.getByRole('button', { name: 'Vincular cuenta de Google' }).click()
  await expect(page.getByText(/Vinculada: /)).toBeVisible()
  await page.getByRole('button', { name: 'Elegir carpeta DIANA' }).click()
  await expect(page.locator('.steps li.done')).toHaveCount(2)
}

test.beforeAll(async () => {
  await reset()
  await seed()
  mkdirSync(FOLDER, { recursive: true })
  const source = join(SYNTHETIC, 'base-304s.mp4')
  for (const [id, counts] of [['P_01', {}], ['P_02', {}], ['P_03', {}], ['P_04', {}], ['P_05', { kick: 3 }], ['P_06', {}], ['P_07', {}]] as const) {
    copyFileSync(source, join(FOLDER, `${id}.mp4`))
    writeFileSync(join(FOLDER, `${id}.csv`), makeCsv(id, counts, sha(source)))
  }
  for (const id of IDS) await publish(id)
  // P_07: el catálogo registra otra huella del video que la del archivo de Drive (material corrupto).
  await publish('P_07', { video_sha256: 'f'.repeat(64) })
})

test('catálogo, lote y distribución 3/3: previsualizar no escribe y repetir no duplica', async ({ browser }) => {
  const admin = await session(browser, 'admin1')
  await admin.getByRole('button', { name: 'Crear estudio' }).click()
  await admin.getByLabel('Código').fill('DIST')
  await admin.getByLabel('Nombre').fill('Distribución')
  await admin.getByRole('dialog').getByRole('button', { name: 'Crear estudio' }).click()
  await admin.getByRole('link', { name: 'DIST', exact: true }).click()
  const catalog = admin.getByRole('region', { name: 'Registrar desde el catálogo de materiales' })
  await expect(catalog).toContainText('7 participantes sincronizados')
  await catalog.getByRole('button', { name: 'Marcar todos' }).click()
  await catalog.getByRole('button', { name: 'Registrar 7' }).click()
  await expect(admin.getByText('Se registraron 7 participantes desde el catálogo')).toBeVisible({ timeout: 20_000 })
  await expect(row(admin, 'P_05')).toContainText('Por elegir en 1 habilidad')

  await admin.getByRole('button', { name: 'Lotes', exact: true }).click()
  await admin.getByRole('button', { name: 'Crear lote' }).click()
  await expect(admin.getByLabel('Código')).toHaveValue('L01')
  await admin.getByLabel('Nombre').fill('Piloto')
  await admin.getByRole('dialog').getByRole('button', { name: 'Crear lote' }).click()
  await row(admin, 'L01').getByRole('button', { name: 'Distribuir' }).click()
  const wizard = admin.getByRole('dialog')
  await expect(wizard.getByLabel('E01 · Evaluador Demo 1')).toBeChecked()
  await expect(wizard.getByLabel('E02 · Evaluador Demo 2')).toBeChecked()
  await wizard.getByLabel('Muestra aleatoria (por ejemplo, piloto)').fill('6')
  await wizard.getByRole('button', { name: 'Previsualizar distribución' }).click()
  await expect(wizard.getByRole('heading', { name: /6 participantes · 6 asignaciones nuevas/ })).toBeVisible()
  await expect(wizard.getByRole('row', { name: /^E01 3/ })).toBeVisible()
  await expect(wizard.getByRole('row', { name: /^E02 3/ })).toBeVisible()
  expect(await list('assignments')).toHaveLength(0)
  await wizard.getByRole('button', { name: 'Confirmar distribución' }).click()
  await expect(admin.getByText('Distribución confirmada: 6 asignaciones nuevas')).toBeVisible({ timeout: 20_000 })
  const assignments = await list('assignments')
  expect(assignments).toHaveLength(6)
  expect(new Set(assignments.map((a) => a.lot_id))).toEqual(new Set(['L01']))
  expect(assignments.every((a) => Number(a.video_size) > 0)).toBe(true)
  const rosters = (await list('rosters')).filter((r) => r.campaign_id === 'DIST' && Object.keys((r.raters as { fields?: object }).fields ?? {}).length > 0)
  expect(rosters.map((r) => r.planned)).toEqual(Array(6).fill('1'))
  // La misma semilla repite la muestra; lo distribuido no se vuelve a proponer.
  const sample = assignments.map((a) => a.video_id).sort()
  await row(admin, 'L01').getByRole('button', { name: 'Distribuir' }).click()
  await admin.getByRole('dialog').getByLabel('Muestra aleatoria (por ejemplo, piloto)').fill('6')
  await admin.getByRole('dialog').getByRole('button', { name: 'Previsualizar distribución' }).click()
  await expect(admin.getByRole('dialog').getByRole('heading', { name: /0 participantes · 0 asignaciones nuevas/ })).toBeVisible()
  await admin.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  expect((await list('assignments')).map((a) => a.video_id).sort()).toEqual(sample)
  await expect(row(admin, 'L01')).toContainText('0 de 6 enviadas')
})

test('evaluador: vincula Google, elige carpeta, descarga con un corte de red y queda verificado', async ({ browser }) => {
  const own = (await list('assignments')).filter((a) => a.rater_uid === 'rater1').map((a) => String(a.video_id)).sort()
  expect(own).toHaveLength(3)
  const page = await session(browser, 'rater1')
  await expect(row(page, own[0])).toContainText('No comprobado')
  await linkAndChoose(page)
  await expect(row(page, own[0])).toContainText('Ausente')
  await expect(page.locator('.facts').first()).toContainText('Asignadas3')
  // Corte de la conexión a mitad del primer video: se reanuda con Range.
  await mock('faults', { cut_after_bytes: 300_000, times: 1 })
  const before = (await mockState()).counters.media
  await page.getByRole('button', { name: /Descargar próximos 3/ }).click()
  for (const id of own) await expect(row(page, id)).toContainText('Verificado', { timeout: 60_000 })
  const files = await local(page)
  for (const id of own) expect([files[`${id}.mp4`], files[`${id}.csv`]]).toEqual([statSync(join(FOLDER, `${id}.mp4`)).size, statSync(join(FOLDER, `${id}.csv`)).size])
  expect((await mockState()).counters.media - before).toBe(7)
  await expect(page.locator('.facts').first()).toContainText('Con archivos locales3')
  // La carpeta se recuerda: al volver, sigue disponible sin elegirla de nuevo.
  await page.reload()
  await expect(row(page, own[0])).toContainText(/Verificado|Disponible/)
  // Abre y evalúa desde la carpeta descargada.
  await row(page, own[0]).getByRole('link', { name: 'Evaluar' }).click()
  await expect(page.getByTestId('video')).toBeVisible({ timeout: 20_000 })
})

test('descargas: archivo existente válido, distinto, CSV ausente, token caducado, permiso retirado y material corrupto', async ({ browser }) => {
  const own = (await list('assignments')).filter((a) => a.rater_uid === 'rater1').map((a) => String(a.video_id)).sort()
  const page = await session(browser, 'rater1')
  await expect(row(page, own[0])).toContainText(/Verificado|Disponible/)
  // CSV borrado y video sustituido por otro archivo: no se sobrescribe sin permiso.
  await page.evaluate(async (id) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('DIANA')
    await dir.removeEntry(`${id}.csv`)
    const w = await (await dir.getFileHandle(`${id}.mp4`)).createWritable()
    await w.write(new Blob(['otro archivo']))
    await w.close()
  }, own[1])
  await page.getByRole('button', { name: 'Volver a leer la carpeta' }).click()
  await expect(row(page, own[1])).toContainText('Incompleto')
  const media = (await mockState()).counters.media
  await row(page, own[1]).getByRole('button', { name: 'Descargar' }).click()
  await expect(row(page, own[1])).toContainText('Archivo distinto', { timeout: 20_000 })
  expect((await mockState()).counters.media).toBe(media)
  expect((await local(page))[`${own[1]}.mp4`]).toBe(12)
  // Token caducado (401) a mitad: se pide otro y continúa.
  await mock('faults', { status: 401, times: 1 })
  await row(page, own[1]).getByRole('button', { name: 'Reemplazar' }).click()
  await expect(row(page, own[1])).toContainText('Verificado', { timeout: 60_000 })
  // Solo falta el CSV: el video válido no se vuelve a descargar.
  await page.evaluate(async (id) => (await (await navigator.storage.getDirectory()).getDirectoryHandle('DIANA')).removeEntry(`${id}.csv`), own[2])
  await page.getByRole('button', { name: 'Volver a leer la carpeta' }).click()
  const counted = (await mockState()).counters.media
  await row(page, own[2]).getByRole('button', { name: 'Descargar' }).click()
  await expect(row(page, own[2])).toContainText('Verificado', { timeout: 30_000 })
  expect((await mockState()).counters.media - counted).toBe(1)
  // Permiso retirado en Drive: el error lo dice y no queda ningún archivo a medias.
  await page.evaluate(async (id) => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('DIANA'); await d.removeEntry(`${id}.mp4`); await d.removeEntry(`${id}.csv`) }, own[2])
  await page.getByRole('button', { name: 'Volver a leer la carpeta' }).click()
  await mock('faults', { status: 403, times: 1 })
  await row(page, own[2]).getByRole('button', { name: 'Descargar' }).click()
  await expect(row(page, own[2])).toContainText('Error de descarga', { timeout: 30_000 })
  await expect(row(page, own[2])).toContainText('denegó el acceso')
  expect(Object.keys(await local(page)).filter((n) => n.startsWith(own[2]))).toEqual([])
  await row(page, own[2]).getByRole('button', { name: 'Reintentar' }).click()
  await expect(row(page, own[2])).toContainText('Verificado', { timeout: 30_000 })

  // Material corrupto: la huella registrada no es la del archivo de Drive.
  const admin = await session(browser, 'admin1')
  await admin.goto('/estudios/DIST?ver=casos')
  await row(admin, 'P_07').getByRole('checkbox').check()
  await admin.getByRole('combobox', { name: 'Evaluador' }).selectOption('rater3')
  await admin.getByRole('button', { name: 'Asignar 1' }).click()
  await expect(admin.getByText('E05 recibió 1')).toBeVisible()
  const rater3 = await session(browser, 'rater3')
  await linkAndChoose(rater3)
  await rater3.getByRole('button', { name: /Descargar próximos 1/ }).click()
  await expect(row(rater3, 'P_07')).toContainText('no coincide con la huella registrada', { timeout: 30_000 })
  expect(Object.keys(await local(rater3))).toEqual([])
})

test('seguridad: archivo ajeno, enlace reenviado, enlace revocado y navegador sin acceso a carpetas', async ({ browser }) => {
  const assignments = await list('assignments')
  const foreign = assignments.find((a) => a.rater_uid === 'rater2')!
  const page = await session(browser, 'rater1')
  // Petición directa a la función por un participante de otra persona, con la sesión de rater1.
  const signIn = await fetch('http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'rater1@demo.test', password: 'demo-1234', returnSecureToken: true }) })
  const { idToken } = await signIn.json() as { idToken: string }
  const r = await fetch('http://127.0.0.1:4174/api/download-access', { method: 'POST', headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ case_ids: [String(foreign.case_id)] }) })
  const status = { status: r.status, body: await r.json() as { items: unknown[] } }
  expect(status.status).toBe(200)
  expect(status.body.items[0]).toMatchObject({ ok: false, error: 'No tiene asignado este participante.' })
  const permissions = (await mockState()).permissions[`drv_${foreign.video_id}_mp4`] ?? []
  expect(permissions.map((p) => p.emailAddress)).not.toContain('rater1@demo.test')

  // Enlace personal: el administrador lo crea; otra persona no ve nada.
  const admin = await session(browser, 'admin1')
  await admin.getByRole('link', { name: 'Distribución' }).click()
  await row(admin, 'E01').getByRole('button', { name: 'Crear enlace' }).click()
  await expect(admin.getByText('Enlace de E01 copiado')).toBeVisible()
  const url = await admin.evaluate(() => navigator.clipboard.readText())
  expect(url).toMatch(/\/descargas\/[A-Za-z0-9_-]{22}$/)
  await page.goto(url)
  await expect(page.getByText('Entrega personal: Piloto')).toBeVisible()
  const other = await session(browser, 'rater2')
  await other.goto(url)
  await expect(other.getByRole('heading', { name: 'Este enlace no está disponible para su cuenta' })).toBeVisible()
  // Un enlace abierto sin sesión pide ingresar y vuelve a la entrega.
  const anonymous = await (await browser.newContext()).newPage()
  await anonymous.goto(url)
  await anonymous.getByLabel('Correo electrónico').fill('rater1@demo.test')
  await anonymous.getByLabel('Contraseña').fill('demo-1234')
  await anonymous.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(anonymous.getByText('Entrega personal: Piloto')).toBeVisible()
  await row(admin, 'E01').getByRole('button', { name: 'Revocar' }).click()
  await expect(row(admin, 'E01').getByRole('button', { name: 'Crear enlace' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Este enlace no está disponible para su cuenta' })).toBeVisible()

  // Navegador sin acceso a carpetas: enlaces restringidos de Drive, sin afirmar nada.
  const firefox = await session(browser, 'rater2', { noFolderApi: true })
  await firefox.getByRole('button', { name: 'Vincular cuenta de Google' }).click()
  await expect(firefox.getByText('Este navegador no puede guardar directamente en una carpeta')).toBeVisible()
  await firefox.getByRole('button', { name: 'Ver enlaces de descarga en Google Drive' }).click()
  const links = firefox.getByRole('dialog').getByRole('link')
  await expect(links.first()).toHaveAttribute('href', /^https:\/\/drive\.google\.com\/file\/d\/drv_P_0\d_(mp4|csv)\/view$/)
  await expect(row(firefox, String(foreign.video_id))).toContainText('No comprobado')
})

test('actualizar accesos: previsualiza, concede lo nuevo, retira al quitar una asignación y respeta lo vigente', async ({ browser }) => {
  const admin = await session(browser, 'admin1')
  // Lo que ya se concedió al descargar no se repite.
  await admin.getByRole('link', { name: 'Distribución' }).click()
  await admin.getByRole('button', { name: 'Actualizar accesos' }).first().click()
  const dialog = admin.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Previsualizar cambios' }).click()
  await expect(dialog.locator('.facts')).toContainText('Permisos por conceder0')
  await expect(dialog.locator('.facts')).toContainText('Permisos por retirar0')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  // Una asignación nueva para E02 (un participante que ya evalúa E01: concordancia) necesita dos permisos.
  const current = (await list('assignments')).filter((a) => a.status !== 'withdrawn')
  const extra = String(current.find((a) => a.rater_uid === 'rater1' && !current.some((b) => b.rater_uid === 'rater2' && b.video_id === a.video_id))!.video_id)
  await admin.goto('/estudios/DIST?ver=casos')
  await row(admin, extra).getByRole('checkbox').check()
  await admin.getByRole('combobox', { name: 'Evaluador' }).selectOption('rater2')
  await admin.getByRole('button', { name: 'Asignar 1' }).click()
  await expect(admin.getByText('E02 recibió 1')).toBeVisible()
  await admin.getByRole('link', { name: 'Distribución' }).click()
  await admin.getByRole('button', { name: 'Actualizar accesos' }).first().click()
  await dialog.getByRole('button', { name: 'Previsualizar cambios' }).click()
  await expect(dialog.locator('.facts')).toContainText('Permisos por conceder2')
  const created = (await mockState()).counters.create
  await expect(dialog.getByRole('button', { name: 'Aplicar 2 cambios' })).toBeEnabled()
  expect((await mockState()).counters.create).toBe(created)
  await dialog.getByRole('button', { name: 'Aplicar 2 cambios' }).click()
  await expect(dialog.getByText(/^Terminado/)).toBeVisible({ timeout: 60_000 })
  await dialog.getByRole('button', { name: 'Cerrar' }).first().click()
  expect((await mockState()).permissions[`drv_${extra}_mp4`].map((p) => p.emailAddress)).toEqual(expect.arrayContaining(['rater1@demo.test', 'rater2@demo.test']))
  // Retirar una asignación: se revocan sus dos archivos y nada más.
  const rater2 = (await list('assignments')).filter((a) => a.rater_uid === 'rater2' && a.status !== 'withdrawn' && a.video_id !== extra && a.video_id !== 'P_07')
  const [gone, kept] = rater2
  await admin.goto('/estudios/DIST?ver=asignaciones')
  await admin.getByRole('row', { name: new RegExp(`${gone.video_id}.*E02`) }).getByRole('button', { name: 'Retirar' }).click()
  await admin.getByLabel('Motivo').fill('Cambio de evaluador')
  await admin.getByRole('button', { name: 'Retirar asignación' }).click()
  await admin.getByRole('link', { name: 'Distribución' }).click()
  await row(admin, 'E02').first().getByRole('button', { name: 'Actualizar accesos' }).click()
  await dialog.getByRole('button', { name: 'Previsualizar cambios' }).click()
  await expect(dialog.locator('.facts')).toContainText('Permisos por retirar2')
  await expect(dialog.locator('.facts')).toContainText('Permisos por conceder0')
  await dialog.getByRole('button', { name: 'Aplicar 2 cambios' }).click()
  await expect(dialog.getByText(/^Terminado/)).toBeVisible({ timeout: 60_000 })
  const permissions = (await mockState()).permissions
  expect(permissions[`drv_${gone.video_id}_mp4`].map((p) => p.emailAddress)).not.toContain('rater2@demo.test')
  expect(permissions[`drv_${kept.video_id}_mp4`].map((p) => p.emailAddress)).toContain('rater2@demo.test')
  expect(permissions[`drv_${extra}_mp4`].map((p) => p.emailAddress)).toContain('rater2@demo.test')
  const revoked = (await list('drive_grants')).filter((g) => g.uid === 'rater2' && g.video_id === gone.video_id)
  expect(revoked.map((g) => g.state)).toEqual(['revoked', 'revoked'])
})

/** Puntúa con teclado todas las casillas (1) y envía. */
async function evaluateAndSubmit(page: Page, id: string) {
  await page.goto('/evaluaciones')
  await row(page, id).getByRole('link', { name: /^(Evaluar|Continuar)$/ }).click()
  await expect(page.locator('.criteria .d1').first()).toBeEnabled({ timeout: 20_000 })
  for (let s = 0; s < 13; s += 1) {
    const cells = await page.locator('.criteria td .choice').count()
    for (let i = 0; i < cells; i += 1) await page.keyboard.press('1')
    if (s < 12) await page.keyboard.press('PageDown')
  }
  await expect(page.getByTestId('decided')).toHaveText('100 de 100')
  await saved(page)
  await page.getByRole('button', { name: 'Revisar y enviar' }).click()
  await page.getByRole('button', { name: 'Enviar evaluación' }).click()
  await expect(page.getByTestId('save-status')).toContainText('Enviada')
}

test('liberación: autorizar, borrar con comprobación y declarar; revisión individual con decisión justificada', async ({ browser }) => {
  const live = (await list('assignments')).filter((a) => a.status !== 'withdrawn')
  const own = live.filter((a) => a.rater_uid === 'rater1').map((a) => String(a.video_id)).sort()
  // Uno con intentos directos y una sola evaluación prevista (sin otro evaluador).
  const direct = own.find((v) => v !== 'P_05' && live.filter((a) => a.video_id === v).length === 1)!
  const rater = await session(browser, 'rater1')
  await evaluateAndSubmit(rater, direct)

  const admin = await session(browser, 'admin1')
  await admin.getByRole('link', { name: 'Distribución' }).click()
  await row(admin, 'E01').getByRole('button', { name: 'Liberar' }).click()
  const dialog = admin.getByRole('dialog')
  await expect(dialog.locator('.facts')).toContainText('Se pueden liberar1')
  await expect(dialog.getByRole('row', { name: new RegExp(own.find((v) => v !== direct)!) })).toContainText('Evaluación sin enviar')
  await dialog.getByRole('button', { name: 'Autorizar liberación de 1' }).click()
  await expect(admin.getByText('Se autorizó la liberación de 1 participantes')).toBeVisible()

  await rater.goto('/evaluaciones')
  const notice = rater.getByRole('region', { name: 'Liberar espacio' })
  await expect(notice).toContainText('Puede liberar espacio en su equipo')
  await expect(notice).toContainText('1 video y su CSV')
  await notice.getByRole('button', { name: 'Liberar espacio' }).click()
  await expect(notice).toHaveCount(0, { timeout: 20_000 })
  const left = await local(rater)
  expect(left[`${direct}.mp4`]).toBeUndefined()
  expect(left[`${direct}.csv`]).toBeUndefined()
  expect(Object.keys(left).length).toBeGreaterThan(0)
  const reports = await list('local_reports')
  expect(reports.map((r) => [r.uid, r.video_id, r.state])).toEqual([['rater1', direct, 'deleted_verified']])
  await admin.reload()
  await expect(row(admin, 'E01').first()).toContainText('1 borrado comprobado')

  // Revisión individual: el revisor descarga solo lo que revisa.
  const judge = await session(browser, 'adj1')
  await judge.goto('/estudios/DIST?ver=adjudicacion')
  await expect(row(judge, direct)).toContainText('Individual')
  await expect(row(judge, direct)).toContainText('Pendiente')
  await linkAndChoose(judge)
  await judge.getByRole('button', { name: /Descargar próximos 1/ }).click()
  await expect.poll(async () => Object.keys(await local(judge)).length, { timeout: 30_000 }).toBe(2)
  await row(judge, direct).getByRole('link', { name: 'Revisar' }).click()
  await expect(judge.getByText('esto es una revisión individual, no una concordancia entre evaluadores')).toBeVisible()
  await expect(judge.getByTestId('material')).toHaveText('Material audiovisual verificado.', { timeout: 20_000 })
  await judge.getByRole('group', { name: 'Decisión revisada' }).getByRole('button', { name: '0 · No cumple' }).click()
  await expect(judge.getByRole('button', { name: 'Cerrar revisión' })).toBeDisabled()
  await judge.getByLabel('Justificación (obligatoria)').fill('El apoyo es con la punta')
  await judge.getByRole('button', { name: 'Guardar' }).click()
  await judge.getByRole('button', { name: 'Cerrar revisión' }).click()
  await expect(judge.getByRole('status').filter({ hasText: 'Revisión cerrada · Decisiones revisadas' })).toBeVisible()
  const review = (await list('reviews'))[0]
  expect([review.status, review.outcome]).toEqual(['final', 'revised'])
  const evaluation = (await list('evaluations')).find((e) => e.video_id === direct && e.status === 'submitted')!
  expect(JSON.stringify(evaluation.decisions)).not.toContain('"0"')
})

/** Accesibilidad, sin desplazamiento horizontal en cinco tamaños y, si se pide, capturas. */
async function check(page: Page, name: string) {
  await accessible(page, name)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(100)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} ${width}`).toBeLessThanOrEqual(0)
    if (SHOTS) { mkdirSync(join(SHOTS, `${width}x${height}`), { recursive: true }); await page.screenshot({ path: join(SHOTS, `${width}x${height}`, `${name}.png`) }) }
  }
  await page.setViewportSize({ width: 1366, height: 768 })
}

test('diseño: paneles nuevos accesibles y sin desbordes en 1366, 1440, 1920, 2560 y tableta', async ({ browser }) => {
  const rater = await session(browser, 'rater1')
  await expect(rater.getByRole('region', { name: 'Archivos de evaluación' })).toBeVisible()
  await check(rater, '30_mis_evaluaciones_descargas')
  const fresh = await session(browser, 'rater2', { noFolderApi: true })
  await expect(fresh.getByRole('region', { name: 'Archivos de evaluación' })).toBeVisible()
  await check(fresh, '31_evaluador_sin_carpeta')
  const admin = await session(browser, 'admin1')
  await admin.getByRole('link', { name: 'Distribución' }).click()
  await expect(admin.getByRole('heading', { name: 'Material por persona y lote' })).toBeVisible()
  await check(admin, '32_distribucion')
  await admin.getByRole('button', { name: 'Actualizar accesos' }).first().click()
  await admin.getByRole('dialog').getByRole('button', { name: 'Previsualizar cambios' }).click()
  await expect(admin.getByRole('dialog').locator('.facts')).toBeVisible()
  await check(admin, '33_actualizar_accesos')
  await admin.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  await admin.goto('/estudios/DIST?ver=lotes')
  await expect(row(admin, 'L01')).toBeVisible()
  await check(admin, '34_lotes')
  await row(admin, 'L01').getByRole('button', { name: 'Distribuir' }).click()
  await admin.getByRole('dialog').getByLabel('Solo participantes todavía no distribuidos').uncheck()
  await admin.getByRole('dialog').getByLabel('Asignar el mismo conjunto').check()
  await admin.getByRole('dialog').getByRole('button', { name: 'Previsualizar distribución' }).click()
  await check(admin, '35_asistente_distribucion')
  await admin.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  await admin.goto('/estudios/DIST?ver=adjudicacion')
  await expect(admin.locator('.facts')).toBeVisible()
  await check(admin, '36_revisiones_administrador')
  const judge = await session(browser, 'adj1')
  await judge.goto('/estudios/DIST?ver=adjudicacion')
  await judge.getByRole('button', { name: 'Todas', exact: true }).click()
  await check(judge, '37_revisiones_revisor')
  await judge.getByRole('link', { name: 'Ver' }).first().click()
  await expect(judge.getByTestId('material')).toHaveText('Material audiovisual verificado.', { timeout: 20_000 })
  await check(judge, '38_revision_individual')
})

test('sin errores de consola ni tráfico de video hacia servidores', () => {
  const requests = all.flatMap((w) => w.requests)
  const origins = new Set(requests.map((r) => new URL(r.url).origin))
  expect([...origins].every((o) => ['http://127.0.0.1:4174', 'http://127.0.0.1:9199', 'http://127.0.0.1:8180'].includes(o))).toBe(true)
  // Ninguna petición sube contenido de video: solo metadatos pequeños.
  for (const r of requests.filter((x) => x.bytes > 0)) expect(r.bytes).toBeLessThan(60_000)
  const unexpected = all.flatMap((w) => w.errors).filter((e) => !/403|401|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|HTTP error has no status|net::ERR/.test(e))
  expect(unexpected).toEqual([])
})
