// Capturas para revisar el diseño. Solo se ejecuta con DIANA_SHOTS=<carpeta>.
// Todo es sintético: figura articulada, códigos inventados y emuladores.
// DIANA_SHOTS_SIZES="1366x768,1920x1080" cambia las resoluciones.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { reset, seed } from '../../scripts/seed-emulator.mjs'
import { makeCsv } from '../unit/fixtures.ts'
import { figureVideo } from './figure.ts'
import { SYNTHETIC } from './setup.ts'

const OUT = process.env.DIANA_SHOTS ?? ''
const SIZES = (process.env.DIANA_SHOTS_SIZES ?? '1366x768').split(',').map((s) => s.split('x').map(Number))
const FOLDER = join(SYNTHETIC, 'Figura')
const CASES = { P_01: {}, P_02: {}, P_03: { run: 3 }, P_04: { catch_two_hands: 3 }, P_05: {}, P_06: {} } as const
test.skip(!OUT, 'Defina DIANA_SHOTS para generar capturas')
test.describe.configure({ mode: 'serial', timeout: 180_000 })
test.beforeAll(async () => {
  if (!OUT) return
  await reset(); await seed()
  for (const [w, h] of SIZES) mkdirSync(join(OUT, `${w}x${h}`), { recursive: true })
  mkdirSync(FOLDER, { recursive: true })
  const video = join(SYNTHETIC, 'figura-304s.mp4')
  await figureVideo(video)
  const sha = createHash('sha256').update(readFileSync(video)).digest('hex')
  for (const [id, counts] of Object.entries(CASES)) { copyFileSync(video, join(FOLDER, `${id}.mp4`)); writeFileSync(join(FOLDER, `${id}.csv`), makeCsv(id, counts, sha)) }
})

async function shot(page: Page, name: string, prepare?: () => Promise<void>) {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await prepare?.()
    await page.waitForTimeout(120)
    const view = page.locator('.player-view')
    if (await view.count() > 0) { const b = (await view.boundingBox())!; console.log(`  [video] ${name} ${width}×${height}: ${Math.round(b.width)}×${Math.round(b.height)}`) }
    await page.screenshot({ path: join(OUT, `${width}x${height}`, `${name}.png`) })
  }
  await page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] })
}
async function enter(page: Page, user: string) {
  await page.goto('/')
  await page.getByLabel('Correo electrónico').fill(`${user}@demo.test`)
  await page.getByLabel('Contraseña').fill('demo-1234')
  await page.getByRole('button', { name: /^(Iniciar sesión|Ingresar)$/ }).click()
  await expect(page.locator('header.site')).toBeVisible()
}
const session = async (browser: Browser, user: string) => { const page = await (await browser.newContext()).newPage(); await enter(page, user); return page }
const row = (page: Page, id: string) => page.getByRole('row', { name: new RegExp(id) })
const open = (page: Page) => page.getByTestId('folder-input').setInputFiles(FOLDER)
/** Deja el video quieto a mitad del gesto para que las capturas sean comparables. */
const still = async (page: Page, offset: number) => {
  await expect.poll(() => page.getByTestId('video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1)
  await page.getByTestId('video').evaluate((v: HTMLVideoElement) => v.pause())
  const slider = page.getByLabel('Posición en el segmento')
  await slider.fill(String(Number(await slider.getAttribute('min')) + offset))
  await page.mouse.move(0, 0)
  await expect.poll(() => page.getByTestId('video').evaluate((v: HTMLVideoElement) => !v.seeking && v.readyState > 1)).toBe(true)
}
async function evaluate(page: Page, id: string, zeros: number[], stop = 13) {
  await row(page, id).getByRole('link').click()
  await expect(page.locator('.criteria .d1').first()).toBeEnabled()
  let n = 0
  for (let s = 0; s < stop; s += 1) {
    const cells = await page.locator('.criteria td .choice').count()
    for (let i = 0; i < cells; i += 1) await page.keyboard.press(zeros.includes(n++) ? '0' : '1')
    if (s < 12) await page.keyboard.press('PageDown')
  }
}
async function submit(page: Page) {
  await expect(page.getByTestId('save-status')).toHaveText('Guardado')
  await page.getByRole('button', { name: 'Revisar y enviar' }).click()
  await page.getByRole('button', { name: 'Enviar evaluación' }).click()
  await expect(page.getByTestId('save-status')).toContainText('Enviada')
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click()
  await page.getByRole('button', { name: /Mis evaluaciones/ }).click()
}

test('recorrido de capturas', async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage()
  await visitor.goto('/')
  await expect(visitor.getByLabel('Contraseña')).toBeVisible()
  await shot(visitor, '01_acceso')

  const sup = await session(browser, 'admin1')
  await expect(sup.getByText('Todavía no hay estudios')).toBeVisible()
  await shot(sup, '02_campanas_vacias')
  await sup.getByRole('button', { name: 'Crear estudio' }).click()
  await sup.getByLabel('Código').fill('DEMO')
  await sup.getByLabel('Nombre').fill('Ensayo sintético')
  await sup.getByRole('dialog').getByRole('button', { name: 'Crear estudio' }).click()
  await sup.getByRole('link', { name: 'DEMO' }).click()
  await open(sup)
  await sup.getByRole('button', { name: 'Marcar los visibles' }).click()
  await shot(sup, '05_registro_participantes')
  await sup.getByRole('button', { name: 'Registrar 6', exact: true }).click()
  await expect(sup.getByText('Se registraron 6')).toBeVisible()
  await sup.getByRole('button', { name: 'Preparación', exact: true }).click()
  await row(sup, 'P_01').getByRole('button', { name: 'Registrar' }).click()
  await sup.getByRole('combobox', { name: 'Mano preferida', exact: true }).selectOption('right')
  await sup.getByLabel('Fuente: Mano preferida').selectOption('original_record')
  await sup.getByRole('button', { name: 'Guardar lateralidad' }).click()
  await expect(row(sup, 'P_01')).toContainText('derecha')
  await shot(sup, '05b_preparacion')
  await row(sup, 'P_04').getByRole('link', { name: 'Elegir intentos' }).click()
  const boxes = sup.locator('.attempts input[type=checkbox]')
  await boxes.nth(0).check(); await boxes.nth(2).check()
  await sup.getByLabel('Papel de la repetición 2').selectOption('interrupted')
  await still(sup, 1.4)
  await shot(sup, '06_seleccion_intentos')
  await sup.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(sup.locator('.work-top strong')).toHaveText('P_03')
  await sup.goto('/estudios/DEMO?ver=casos')
  for (const rater of ['rater1', 'rater2']) {
    await sup.getByRole('button', { name: 'Seleccionar todos' }).click()
    await sup.getByRole('combobox', { name: 'Evaluador' }).selectOption(rater)
    await sup.getByRole('button', { name: 'Asignar 6' }).click()
    await expect(sup.getByText(/recibió 6 participantes/)).toBeVisible()
  }

  const [a, b] = [await session(browser, 'rater1'), await session(browser, 'rater2')]
  await Promise.all([a, b].map(open))
  await Promise.all([evaluate(a, 'P_02', [3, 20, 41]).then(() => submit(a)), evaluate(b, 'P_02', [3, 28]).then(() => submit(b))])
  await Promise.all([evaluate(a, 'P_05', [7]).then(() => submit(a)), evaluate(b, 'P_05', [7]).then(() => submit(b))])
  await evaluate(a, 'P_01', [2, 9], 2)
  await a.locator('.skills button').first().click()
  await a.getByRole('button', { name: 'Criterio 3, intento 1: no observable' }).click()
  await a.keyboard.press('1')
  await still(a, 2.4)
  await a.getByRole('button', { name: /Marcar instante/ }).click()
  await expect(a.getByTestId('save-status')).toHaveText('Guardado')
  await shot(a, '08_evaluacion_carrera')
  await a.locator('.skills button', { hasText: 'Golpe' }).first().click()
  await still(a, 1.4)
  await a.getByRole('button', { name: 'Criterio 1, intento 1: cumple', exact: true }).click()
  await a.getByRole('button', { name: 'Criterio 2, intento 1: no cumple', exact: true }).click()
  await shot(a, '09_evaluacion_cinco_criterios')
  await a.keyboard.press('h')
  await shot(a, '10_guia_observacion')
  await a.keyboard.press('h')
  await a.keyboard.press('v')
  await shot(a, '11_reproductor_ampliado')
  await a.keyboard.press('v')
  await a.getByRole('button', { name: 'Revisar y enviar' }).click()
  await shot(a, '11b_revision')
  await a.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click()
  await a.getByRole('button', { name: /Mis evaluaciones/ }).click()
  await a.getByRole('button', { name: /Todas/ }).click()
  await expect(row(a, 'P_01')).toContainText('En progreso')
  await shot(a, '07_mis_evaluaciones')

  await sup.goto('/estudios')
  await expect(sup.getByRole('link', { name: 'DEMO' })).toBeVisible()
  await sup.waitForLoadState('networkidle')
  await shot(sup, '03_campanas')
  await sup.goto('/estudios/DEMO?ver=asignaciones')
  await expect(row(sup, 'P_06').first()).toBeVisible()
  await shot(sup, '05c_asignaciones')
  await sup.goto('/estudios/DEMO?ver=resultados')
  await sup.getByRole('button', { name: 'Cargar resultados' }).click()
  await expect(sup.getByText('Acuerdo por habilidad')).toBeVisible()
  await shot(sup, '13_resultados')
  await shot(sup, '14_exportacion', () => sup.getByRole('button', { name: 'CSV por criterio' }).scrollIntoViewIfNeeded())

  const adj = await session(browser, 'adj1')
  await adj.goto('/estudios/DEMO?ver=adjudicacion')
  await row(adj, 'P_02').getByRole('link').click()
  await open(adj)
  await expect(adj.getByRole('button', { name: '1 · Cumple' })).toBeEnabled()
  await adj.getByRole('button', { name: '1 · Cumple' }).click()
  await adj.getByLabel(/Justificación/).fill('Se observa en el segundo ciclo de carrera')
  await still(adj, 2.4)
  await shot(adj, '12_adjudicacion')

  const admin = await session(browser, 'admin1')
  await admin.getByRole('link', { name: 'Usuarios' }).click()
  await expect(admin.getByRole('cell', { name: 'E05', exact: true })).toBeVisible()
  await shot(admin, '04_usuarios')
})
