// Regresiones de la tercera iteración: identidad, espacio de trabajo y
// accesibilidad. Todo es sintético y ocurre en los emuladores.
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { reset, seed } from '../../scripts/seed-emulator.mjs'
import { accessible, login, openFolder, registerAll, saved, videoState, videoTime, watch } from './helpers.ts'
import { SYNTHETIC } from './setup.ts'

const FOLDER = join(SYNTHETIC, 'Piloto')
const SIZES = [[1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [1024, 768], [820, 1180]] as const
test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => { await reset(); await seed() })
const all: ReturnType<typeof watch>[] = []

async function session(browser: Browser, user: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  all.push(watch(page))
  await login(page, user)
  return page
}
const row = (page: Page, id: string) => page.getByRole('row', { name: new RegExp(id) })
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!
async function evaluate(page: Page, id: string) {
  await openFolder(page, FOLDER)
  await row(page, id).getByRole('link').click()
  await expect(page.locator('.criteria .d1').first()).toBeEnabled()
  await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
test('acceso: marca, fuentes propias, contraseña visible y recuperación', async ({ page }) => {
  all.push(watch(page))
  await page.goto('/')
  await expect(page.getByRole('img', { name: 'DIANA Annotation Tool' })).toBeVisible()
  expect(await page.getByRole('img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(400)
  expect(await page.evaluate(async () => { await document.fonts.ready; return [document.fonts.check('600 20px Poppins'), document.fonts.check('14px Inter'), [...document.fonts].filter((f) => f.status === 'loaded').length > 1] })).toEqual([true, true, true])
  const password = page.getByLabel('Contraseña')
  await password.fill('secreto')
  await expect(password).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Mostrar' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Olvidé mi contraseña' }).click()
  await expect(page.getByRole('alert')).toHaveText('Escriba primero su correo electrónico.')
  await page.getByLabel('Correo electrónico').fill('rater1@demo.test')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos.')
  await accessible(page, 'acceso')
})

test('gestión: estudios vacíos y con avance, usuarios con filtros y menú de perfil', async ({ browser }) => {
  const page = await session(browser, 'admin1')
  await expect(page.getByRole('heading', { name: 'Todavía no hay estudios' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Crear estudio' })).toHaveCount(1)
  await accessible(page, 'estudios vacíos')
  await page.getByRole('button', { name: 'Crear estudio' }).click()
  await page.getByLabel('Código').fill('DIS')
  await page.getByLabel('Nombre').fill('Rediseño')
  await page.getByRole('dialog').getByRole('button', { name: 'Crear estudio' }).click()
  await page.getByRole('link', { name: 'DIS', exact: true }).click()
  await openFolder(page, FOLDER)
  await registerAll(page, 6)
  await expect(page.getByText('Se registraron 6')).toBeVisible()
  await page.getByRole('button', { name: 'Seleccionar todos' }).click()
  await page.getByRole('combobox', { name: 'Evaluador' }).selectOption('rater1')
  await page.getByRole('button', { name: 'Asignar 6' }).click()
  await expect(page.getByText(/recibió 6 participantes/)).toBeVisible()
  for (const tab of ['Participantes', 'Preparación', 'Asignaciones', 'Revisiones', 'Resultados', 'Registro']) {
    await page.getByRole('button', { name: tab, exact: true }).click()
    await page.waitForLoadState('networkidle')
    await accessible(page, tab)
    for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); expect(await overflow(page), `${tab} ${width}`).toBeLessThanOrEqual(0) }
    await page.setViewportSize({ width: 1366, height: 768 })
  }
  await page.getByRole('link', { name: 'Estudios', exact: true }).click()
  await expect(row(page, 'DIS')).toContainText('0 de 6 · faltan 6')
  await expect(row(page, 'DIS').getByRole('cell', { name: '6', exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Usuarios' }).click()
  await page.getByLabel('Filtrar por rol').selectOption('rater')
  await expect(page.locator('tbody tr')).toHaveCount(3)
  await page.getByLabel('Buscar usuario').fill('e05')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.getByRole('button', { name: 'Sin acceso (0)' }).click()
  await expect(page.getByText('Ningún usuario coincide')).toBeVisible()
  await accessible(page, 'usuarios')

  const menu = page.getByTestId('user-menu')
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.menu-panel')).toContainText('admin1@demo.test')
  await expect(page.locator('.menu-panel')).toContainText(/Versión0\.\d+\.\d+/)
  await accessible(page, 'menú')
  await page.keyboard.press('Escape')
  await expect(page.locator('.menu-panel')).toHaveCount(0)
  await expect(menu).toBeFocused()
  await page.getByRole('button', { name: 'Ayuda' }).click()
  await expect(page.getByRole('dialog', { name: 'Ayuda' })).toContainText('Abra el estudio')
})

test('solo se puntúa el intento en pantalla, y 1 y 0 se ven igual al elegirlos', async ({ browser }) => {
  const page = await session(browser, 'rater1')
  await accessible(page, 'mis evaluaciones')
  await evaluate(page, 'P_01')
  const cell = (n: number, t: number, what: string) => page.getByRole('button', { name: `Criterio ${n}, intento ${t}: ${what}`, exact: true })
  const tag = page.locator('.player-tag')
  // El primer clic en la columna del intento 2 lo muestra, pero no registra nada.
  await cell(1, 2, 'cumple').click()
  await expect(tag).toHaveText('Carrera · Intento 2')
  await expect(page.getByText('Ahora ve el intento 2')).toBeVisible()
  await expect(page.getByTestId('decided')).toHaveText('0 de 100')
  await expect.poll(() => videoTime(page)).toBeGreaterThan(19.9)
  await cell(1, 2, 'cumple').click()
  await expect(page.getByTestId('decided')).toHaveText('1 de 100')
  await expect(page.getByText('Ahora ve el intento 2')).toHaveCount(0)
  // Lo mismo con «no observable» y de vuelta al intento 1.
  await cell(2, 1, 'no observable').click()
  await expect(tag).toHaveText('Carrera · Intento 1')
  await expect(page.getByRole('group', { name: 'Motivo de no observable' })).toHaveCount(0)
  await cell(2, 1, 'no cumple').click()
  await cell(3, 1, 'cumple').click()
  const color = (n: number, what: string) => cell(n, 1, what).evaluate((b) => { const s = getComputedStyle(b); return [s.backgroundColor, s.color, s.borderColor].join() })
  await page.mouse.move(0, 0)
  await expect.poll(async () => await color(2, 'no cumple') === await color(3, 'cumple')).toBe(true)
  expect(await color(3, 'cumple')).toContain('rgb(107, 54, 179)')
  // La lista cuenta decisiones y no muestra puntajes.
  await expect(page.locator('.skills [aria-current]')).toContainText('3/8')
  await saved(page)
})

test('línea temporal: tiempo bajo el puntero, márgenes y evidencias', async ({ browser }) => {
  const page = await session(browser, 'rater1')
  await evaluate(page, 'P_01')
  const slider = page.getByLabel('Posición en el segmento')
  await slider.fill('12')
  await page.getByRole('button', { name: 'Criterio 1, intento 1: cumple', exact: true }).click()
  await page.keyboard.press('m')
  const mark = page.getByRole('button', { name: 'Ir al instante de Criterio 1' })
  await expect(mark).toBeVisible()
  // La marca, el pulgar y el progreso coinciden en el mismo punto de la pista.
  const track = await box(page, '.timeline-track')
  const at = await box(page, '.timeline-marks button')
  expect(Math.abs(at.x + at.width / 2 - (track.x + track.width * 0.4))).toBeLessThan(3)
  await slider.fill('14')
  await mark.click()
  await expect.poll(() => videoTime(page)).toBeCloseTo(12, 1)
  await page.mouse.move(track.x + track.width / 2, track.y + 5)
  await expect(page.locator('.timeline output')).toHaveText(/^2,(49|50|51) s$/)
  // Un clic en la pista lleva al tiempo que anunciaba.
  await page.mouse.click(track.x + track.width / 2, track.y + 5)
  await expect.poll(() => videoTime(page)).toBeCloseTo(12.5, 1)
  // Con margen, el intervalo del CSV sigue delimitado: 1 s de 7 a cada lado.
  await page.getByLabel('Margen').selectOption('1')
  const [wide, core] = [await box(page, '.timeline-track'), await box(page, '.timeline-core')]
  expect((core.x - wide.x) / wide.width).toBeCloseTo(1 / 7, 1)
  expect(core.width / wide.width).toBeCloseTo(5 / 7, 1)
  await saved(page)
})

test('espacio de trabajo: lista plegable, video ampliado y guía sin mover los criterios', async ({ browser }) => {
  const page = await session(browser, 'rater1')
  await evaluate(page, 'P_02')
  const places = () => page.locator('.criteria .d1').evaluateAll((b) => b.map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)].join() }))
  const [before, normal] = [await places(), await box(page, '.player-view')]
  expect(normal.width).toBeGreaterThan(680)
  await page.keyboard.press('h')
  await expect(page.getByRole('complementary', { name: 'Qué observar en el criterio 1' })).toBeVisible()
  await expect(page.getByTestId('video')).toBeVisible()
  expect(await places()).toEqual(before)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('complementary', { name: 'Qué observar en el criterio 2' })).toBeVisible()
  expect(await places()).toEqual(before)
  await accessible(page, 'evaluación con guía')
  await page.keyboard.press('h')
  await page.keyboard.press('v')
  await expect(page.locator('.skills')).toBeHidden()
  await expect(page.locator('header.site')).toBeHidden()
  const large = await box(page, '.player-view')
  expect((large.width * large.height) / (normal.width * normal.height)).toBeGreaterThan(1.3)
  await page.keyboard.press('PageDown')
  await expect(page.locator('.player-tag')).toContainText('Galope')
  await page.getByRole('button', { name: 'Reducir' }).click()
  await accessible(page, 'evaluación')

  await expect(page.locator('.skills .name').nth(6)).toHaveText('Golpe 2 manos')
  await page.getByRole('button', { name: 'Ampliar la lista de habilidades' }).click()
  await expect(page.locator('.skills .name').nth(6)).toHaveText('Golpe con dos manos')
  await page.reload()
  await openFolder(page, FOLDER)
  await expect(page.locator('.skills .name').nth(6)).toHaveText('Golpe con dos manos')
  await page.getByRole('button', { name: 'Contraer la lista de habilidades' }).click()
  await expect(page.locator('.skills .name').nth(6)).toHaveText('Golpe 2 manos')
})

test('las 13 habilidades caben sin desplazar la página en cada resolución de escritorio', async ({ browser }) => {
  const page = await session(browser, 'rater1')
  await evaluate(page, 'P_02')
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    for (let s = 0; s < 13; s += 1) {
      await page.locator('.skills button').nth(s).click()
      expect(await overflow(page), `${width} habilidad ${s + 1}`).toBeLessThanOrEqual(0)
      expect(await page.locator('.skills .name').evaluateAll((n) => n.filter((x) => x.scrollWidth > x.clientWidth).length)).toBe(0)
      const small = await page.locator('.criteria button:not(.link), .transport button').evaluateAll((b) => b.filter((x) => { const r = x.getBoundingClientRect(); return r.width < 32 || r.height < 30 }).length)
      expect(small, `${width} controles pequeños`).toBe(0)
      if (width < 1366) continue
      const [table, foot, bar] = [await box(page, '.criteria'), await box(page, '.work-foot'), await box(page, '.player-bar')]
      expect(table.y + table.height, `${width}×${height}, criterios de la habilidad ${s + 1}`).toBeLessThanOrEqual(foot.y)
      expect(bar.y + bar.height, `${width} controles`).toBeLessThanOrEqual(height)
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${width} desplazamiento`).toBeLessThanOrEqual(0)
    }
  }
})

test('sin recursos externos ni errores de consola', () => {
  expect(new Set(all.flatMap((w) => w.requests).map((r) => new URL(r.url).origin))).toEqual(new Set(['http://127.0.0.1:4174', 'http://127.0.0.1:9199', 'http://127.0.0.1:8180']))
  expect(all.flatMap((w) => w.errors).filter((e) => !/400/.test(e))).toEqual([])
})
