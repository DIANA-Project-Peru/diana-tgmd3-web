// Compatibilidad con la colección real. Solo se ejecuta si DIANA_DATA_DIR
// apunta a la carpeta local. No guarda imágenes ni datos: solo recuentos.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { initialSelection, pendingSkills } from '../../src/domain/cases/selection.ts'
import { readSegmentation } from '../../src/domain/segmentation/index.ts'
import { reset, seed } from '../../scripts/seed-emulator.mjs'
import { login, openFolder, registerAll, saved, videoState, videoTime, watch } from './helpers.ts'

const DIR = process.env.DIANA_DATA_DIR ?? ''
test.skip(!DIR, 'Defina DIANA_DATA_DIR para probar la colección real')
test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => { if (DIR) { await reset(); await seed() } })
const log = (label: string, value: unknown) => console.log(`  [real] ${label}: ${String(value)}`)

test('registro de los 77 casos', async ({ page }) => {
  const net = watch(page)
  await login(page, 'admin1')
  await page.getByRole('button', { name: 'Crear estudio' }).click()
  await page.getByLabel('Código').fill('REAL')
  await page.getByLabel('Nombre').fill('Prueba local')
  await page.getByRole('dialog').getByRole('button', { name: 'Crear estudio' }).click()
  await page.getByRole('link', { name: 'REAL' }).click()
  const start = Date.now()
  await openFolder(page, DIR)
  await expect(page.getByText('77 pares listos')).toBeVisible()
  log('importar carpeta y validar 77 CSV (ms)', Date.now() - start)
  await expect(page.getByText('con incidencias')).toHaveCount(0)
  await registerAll(page, 77)
  await expect(page.getByText('Se registraron 77')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('cell', { name: 'Automática (dos elegibles)' })).toHaveCount(49)
  await expect(page.getByRole('cell', { name: /Por elegir en/ })).toHaveCount(28)
  const segments = await page.locator('tbody tr td:nth-child(3)').allTextContents()
  expect(segments.reduce((a, b) => a + Number(b), 0)).toBe(2038)
  await page.getByRole('button', { name: 'Seleccionar todos' }).click()
  await page.getByRole('combobox', { name: 'Evaluador' }).selectOption('rater1')
  await page.getByRole('button', { name: 'Asignar 77' }).click()
  await expect(page.getByText('E01 recibió 77')).toBeVisible({ timeout: 60_000 })
  log('bytes enviados al registrar y asignar', net.requests.reduce((a, r) => a + r.bytes, 0))
  expect(net.errors).toEqual([])
})

test('piloto: ocho participantes desde la carpeta completa, para dos evaluadores', async ({ page }) => {
  await login(page, 'admin1')
  await page.getByRole('button', { name: 'Crear estudio' }).click()
  await page.getByLabel('Código').fill('OCHO')
  await page.getByLabel('Nombre').fill('Ocho')
  await page.getByRole('dialog').getByRole('button', { name: 'Crear estudio' }).click()
  await page.getByRole('link', { name: 'OCHO' }).click()
  await openFolder(page, DIR)
  const picker = page.getByRole('region', { name: 'Registrar participantes' })
  // DIANA_PILOT_IDS="id1,id2,…" usa una lista concreta; si no, 6 directos y 2 con extras.
  const ids = (process.env.DIANA_PILOT_IDS ?? '').split(',').filter(Boolean)
  if (ids.length > 0) {
    for (const id of ids) { await picker.getByLabel('Buscar en la carpeta').fill(id); await picker.getByRole('checkbox').check() }
  } else {
    for (const [kind, n] of [[/^Directos/, 6], [/^Con intentos/, 2]] as const) { await picker.getByRole('button', { name: kind }).click(); for (let i = 0; i < n; i += 1) await picker.getByRole('checkbox').nth(i).check() }
  }
  await picker.getByRole('button', { name: 'Registrar 8' }).click()
  await expect(page.getByText('Se registraron 8 participantes')).toBeVisible()
  const segments = await page.locator('.data tbody tr td:nth-child(3)').allTextContents()
  log('piloto: segmentos por participante', segments.join(' '))
  expect(segments).toHaveLength(8)
  expect(segments.filter((x) => x === '26')).toHaveLength(6)
  for (const rater of ['rater1', 'rater2']) {
    await page.getByRole('button', { name: 'Seleccionar todos' }).click()
    await page.getByRole('combobox', { name: 'Evaluador' }).selectOption(rater)
    await page.getByRole('button', { name: 'Asignar 8' }).click()
    await expect(page.getByText(/recibió 8 participantes/)).toBeVisible()
  }
  await expect(page.locator('.facts')).toContainText('0 de 16')
})

test('las 36 selecciones pendientes se pueden recorrer y ver, sin decidir nada', async ({ page }) => {
  test.setTimeout(240_000)
  await login(page, 'admin1')
  await page.getByRole('link', { name: 'REAL' }).click()
  await openFolder(page, DIR)
  await page.getByRole('button', { name: 'Preparación' }).click()
  await expect(page.getByTestId('selection-progress')).toContainText('0 de 36 selecciones')
  await page.getByRole('link', { name: 'Elegir intentos: empezar' }).click()
  const seen = new Set<string>()
  let repetitions = 0
  let skills = 0
  while (true) {
    await expect(page.getByTestId('video')).toBeVisible({ timeout: 60_000 })
    await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)
    seen.add(await page.locator('.work-top strong').innerText())
    const count = await page.locator('.skills button').count()
    for (let s = 0; s < count; s += 1) {
      await page.locator('.skills button').nth(s).click()
      const views = page.getByRole('button', { name: /^Ver repetición/ })
      expect(await views.count()).toBe(3)
      for (let r = 0; r < 3; r += 1) {
        await views.nth(r).click()
        await expect.poll(() => page.getByTestId('video').evaluate((v: HTMLVideoElement) => !v.seeking && v.readyState > 1), { intervals: [20] }).toBe(true)
        repetitions += 1
      }
      skills += 1
    }
    await expect(page.getByRole('button', { name: /^Confirmar/ })).toBeDisabled()
    if (seen.size === 28) break
    const before = await page.locator('.work-top strong').innerText()
    await page.getByRole('link', { name: 'Dejar para después' }).click()
    await expect(page.locator('.work-top strong')).not.toHaveText(before)
  }
  log('casos / selecciones / repeticiones vistas', `${seen.size} / ${skills} / ${repetitions}`)
  expect([seen.size, skills, repetitions]).toEqual([28, 36, 108])
})

test('evaluación completa de un video real AV1', async ({ page }) => {
  const net = watch(page)
  await login(page, 'rater1')
  await openFolder(page, DIR)
  await expect(page.getByText('77 pares listos')).toBeVisible()
  const start = Date.now()
  await page.getByRole('row', { name: /REAL/ }).first().getByRole('link').click()
  await expect(page.getByTestId('video')).toBeVisible({ timeout: 60_000 })
  log('abrir y verificar SHA-256 del primer video (ms)', Date.now() - start)
  await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)
  await expect(page.locator('.criteria .d1').first()).toBeEnabled()
  // Recorre los 26 intentos y mide cuánto tarda en mostrar cada inicio.
  const waits: number[] = []
  for (let s = 0; s < 13; s += 1) {
    for (const key of ['a', 'd']) {
      const t = Date.now()
      if (key === 'a' && s > 0) await page.keyboard.press('PageDown')
      if (key === 'd') await page.keyboard.press('d')
      await expect.poll(() => page.getByTestId('video').evaluate((v: HTMLVideoElement) => !v.seeking && v.readyState > 1), { intervals: [20] }).toBe(true)
      waits.push(Date.now() - t)
    }
    const cells = await page.locator('.criteria td .choice').count()
    await page.keyboard.press('a')
    for (let i = 0; i < cells; i += 1) await page.keyboard.press(i % 3 ? '1' : '0')
  }
  waits.sort((a, b) => a - b)
  log('cambio de intento, mediana / máximo (ms)', `${waits[13]} / ${waits[25]}`)
  await expect(page.getByTestId('decided')).toHaveText('100 de 100')
  await saved(page)
  // Fluidez a velocidad normal.
  await page.keyboard.press('r')
  const before = await page.getByTestId('video').evaluate((v: HTMLVideoElement) => { const q = v.getVideoPlaybackQuality(); return [q.totalVideoFrames, q.droppedVideoFrames] })
  await page.waitForTimeout(2000)
  const after = await page.getByTestId('video').evaluate((v: HTMLVideoElement) => { const q = v.getVideoPlaybackQuality(); return [q.totalVideoFrames, q.droppedVideoFrames] })
  log('fotogramas en 2 s / perdidos', `${after[0] - before[0]} / ${after[1] - before[1]}`)
  expect(await videoTime(page)).toBeGreaterThan(0)
  await page.reload()
  await openFolder(page, DIR)
  await expect(page.getByTestId('decided')).toHaveText('100 de 100', { timeout: 60_000 })
  const store = net.requests.filter((r) => r.url.includes(':8180'))
  log('peticiones a Firestore en toda la evaluación', store.length)
  log('bytes enviados en toda la evaluación', net.requests.reduce((a, r) => a + r.bytes, 0))
  expect(Math.max(...net.requests.map((r) => r.bytes))).toBeLessThan(60_000)
  expect(net.errors).toEqual([])
})

test('recursos: seis videos seguidos no acumulan elementos ni memoria', async ({ page }) => {
  await login(page, 'rater1')
  await openFolder(page, DIR)
  await page.getByRole('button', { name: /Todas/ }).click()
  const cdp = await page.context().newCDPSession(page)
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return ((await cdp.send('Runtime.getHeapUsage')) as { usedSize: number }).usedSize / 1e6 }
  const sizes: number[] = []
  // Seis participantes con los dos intentos directos (los demás no muestran video hasta elegirlos).
  const ids = DIR ? readdirSync(DIR).filter((n) => n.endsWith('.csv')).map((n) => n.slice(0, -4)).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })) : []
  const direct = ids.flatMap((id, i) => pendingSkills(initialSelection(readSegmentation(readFileSync(join(DIR, `${id}.csv`), 'utf8'), id).segmentation!.segments)).length === 0 ? [i] : [])
  for (const position of direct.slice(2, 8)) {
    await page.getByRole('row', { name: /REAL/ }).nth(position).getByRole('link').click()
    await expect(page.getByTestId('video')).toBeVisible({ timeout: 60_000 })
    await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)
    await page.getByRole('button', { name: /Mis evaluaciones/ }).click()
    await expect(page.getByTestId('video')).toHaveCount(0)
    await page.getByRole('button', { name: /Todas/ }).click()
    sizes.push(await heap())
  }
  log('memoria JS tras cada video (MB)', sizes.map((x) => x.toFixed(1)).join(' '))
  expect(sizes[5]).toBeLessThan(sizes[0] + 15)
})

test('los 77 videos se decodifican y cubren todos sus tiempos', async ({ page }) => {
  test.setTimeout(240_000)
  await page.goto('/')
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'todos'; i.setAttribute('webkitdirectory', ''); document.body.append(i) })
  await page.locator('#todos').setInputFiles(DIR)
  const result = await page.evaluate(async () => {
    const files = [...(document.getElementById('todos') as HTMLInputElement).files!]
    const bad: string[] = []
    let ok = 0
    const once = (v: HTMLVideoElement, name: string) => new Promise<void>((resolve, reject) => { v.addEventListener(name, () => resolve(), { once: true }); v.addEventListener('error', () => reject(new Error('decodificación')), { once: true }) })
    for (const csv of files.filter((f) => f.name.endsWith('.csv'))) {
      const id = csv.name.slice(0, -4)
      const rows = (await csv.text()).trim().split('\n').slice(1).map((l) => l.replaceAll('"', '').split(','))
      const v = document.createElement('video')
      const url = URL.createObjectURL(files.find((f) => f.name === `${id}.mp4`)!)
      try {
        v.muted = true; v.preload = 'auto'; v.src = url
        await once(v, 'loadeddata')
        if (Math.max(...rows.map((r) => Number(r[4]))) > v.duration + 0.1) bad.push(`${id} duración`)
        for (const r of [rows[0], rows[rows.length - 1]]) { const wait = once(v, 'seeked'); v.currentTime = (Number(r[3]) + Number(r[4])) / 2; await wait }
        if (v.videoWidth === 0 || v.readyState < 2) bad.push(`${id} imagen`)
        else ok += 1
      } catch (e) { bad.push(`${id} ${(e as Error).message}`) }
      v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url)
    }
    return { ok, bad }
  })
  log('videos decodificados', result.ok)
  expect(result).toEqual({ ok: 77, bad: [] })
})
