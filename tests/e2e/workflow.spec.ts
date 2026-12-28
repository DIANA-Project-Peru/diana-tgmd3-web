import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { parseCsv } from '../../src/domain/segmentation/csv.ts'
import { reset, seed } from '../../scripts/seed-emulator.mjs'
import { login, openFolder, registerAll, saved, videoState, videoTime, watch } from './helpers.ts'
import { SYNTHETIC } from './setup.ts'

const FOLDER = join(SYNTHETIC, 'Videos')
test.describe.configure({ mode: 'serial' })
const all: ReturnType<typeof watch>[] = []
test.beforeAll(async () => { await reset(); await seed() })

async function session(browser: Browser, user: string): Promise<Page> {
  const page = await (await browser.newContext({ acceptDownloads: true })).newPage()
  all.push(watch(page))
  await login(page, user)
  return page
}
async function csvOf(page: Page, button: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()])
  const [header, ...rows] = parseCsv(readFileSync(await download.path(), 'utf8'))
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])))
}
/** Puntúa toda la evaluación con el teclado; `value` decide cada casilla. */
async function scoreAll(page: Page, value: (n: number) => '1' | '0' = () => '1') {
  await expect(page.getByTestId('decided')).toHaveText('0 de 100')
  await expect(page.locator('.criteria .d1').first()).toBeEnabled()
  let n = 0
  for (let skill = 0; skill < 13; skill += 1) {
    const cells = (await page.locator('.criteria td .choice').count())
    for (let i = 0; i < cells; i += 1) await page.keyboard.press(value(n++))
    if (skill < 12) await page.keyboard.press('PageDown')
  }
  await expect(page.getByTestId('decided')).toHaveText('100 de 100')
  await saved(page)
}

test('administración: invita, habilita acceso y rechaza cuentas sin perfil', async ({ browser }) => {
  const page = await session(browser, 'admin1')
  await page.getByRole('link', { name: 'Usuarios' }).click()
  await page.getByRole('button', { name: 'Invitar usuario' }).click()
  await page.getByLabel('Nombre').fill('Nueva Persona')
  await page.getByRole('dialog').getByLabel('Correo electrónico').fill('nueva@demo.test')
  await page.getByLabel('Código').fill('E03')
  await page.getByRole('button', { name: 'Invitar', exact: true }).click()
  await expect(page.getByText('Se invitó a nueva@demo.test')).toBeVisible()
  await expect(page.getByRole('cell', { name: 'E03', exact: true })).toBeVisible()
  // El administrador conserva su sesión.
  await expect(page.getByText('ADM01 · Administrador')).toBeVisible()
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('row', { name: /E03/ }).getByRole('button', { name: 'Deshabilitar' }).click()
  await expect(page.getByRole('row', { name: /E03/ })).toContainText('Deshabilitado')
})

test('supervisión: campaña, registro desde carpeta, elección de intentos y asignación', async ({ browser }) => {
  const page = await session(browser, 'sup1')
  await page.getByRole('button', { name: 'Crear campaña' }).click()
  await page.getByLabel('Código').fill('SYN')
  await page.getByLabel('Nombre').fill('Campaña sintética')
  await page.getByRole('dialog').getByRole('button', { name: 'Crear campaña' }).click()
  await page.getByRole('link', { name: 'SYN' }).click()
  await openFolder(page, FOLDER)
  await expect(page.getByText('2 pares listos en esta carpeta')).toBeVisible()
  await expect(page.getByText('1 archivo con incidencias')).toBeVisible()
  await registerAll(page, 2)
  await expect(page.getByText('Se registraron 2 participantes')).toBeVisible()
  await expect(page.getByRole('row', { name: /SYN_0001/ })).toContainText('Automática')
  await expect(page.getByRole('row', { name: /SYN_0002/ })).toContainText('Por elegir en 1 habilidad')

  await page.getByRole('button', { name: 'Seleccionar todos' }).click()
  await page.getByRole('combobox', { name: 'Evaluador' }).selectOption('rater1')
  await page.getByRole('button', { name: 'Asignar 2' }).click()
  await expect(page.getByText('E01 recibió 2 participantes')).toBeVisible()
  await page.getByLabel('Seleccionar SYN_0001').check()
  await page.getByRole('combobox', { name: 'Evaluador' }).selectOption('rater2')
  await page.getByRole('button', { name: 'Asignar 1' }).click()
  await expect(page.getByRole('row', { name: /SYN_0001/ })).toContainText('E01, E02')

  await page.getByRole('row', { name: /SYN_0002/ }).getByRole('link', { name: 'Elegir intentos' }).click()
  await expect(page.getByRole('heading', { name: 'Patear una pelota estática' })).toBeVisible()
  const confirm = page.getByRole('button', { name: 'Confirmar intentos' })
  await expect(page.getByRole('checkbox', { name: 'Puntuar' })).toHaveCount(3)
  await expect(confirm).toBeDisabled()
  await page.locator('.attempts input[type=checkbox]').nth(0).check()
  await page.locator('.attempts input[type=checkbox]').nth(2).check()
  await expect(confirm).toBeDisabled()
  await page.getByLabel('Papel de la repetición 2').selectOption('interrupted')
  await confirm.click()
  await expect(page.getByTestId('selection-progress')).toContainText('1 de 1')
  await page.getByRole('button', { name: 'Participantes', exact: true }).click()
  await expect(page.getByRole('row', { name: /SYN_0002/ })).toContainText('Confirmada por supervisor')
})

test('evaluador: reproductor, puntuación, recuperación, corte de red, envío y exportación', async ({ browser }) => {
  const page = await session(browser, 'rater1')
  await expect(page.getByRole('row', { name: /SYN_0001/ })).toContainText('Carpeta sin abrir')
  await openFolder(page, FOLDER)
  await page.getByRole('row', { name: /SYN_0001/ }).getByRole('link', { name: 'Evaluar' }).click()
  await expect(page.getByTestId('video')).toBeVisible()
  await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)

  // Reproductor: segmento 1 = 10–15 s.
  expect(await videoTime(page)).toBeCloseTo(10, 1)
  await page.keyboard.press('.')
  await expect.poll(() => videoTime(page)).toBeGreaterThan(10.01)
  const one = await videoTime(page)
  await page.keyboard.press('.')
  await expect.poll(() => videoTime(page)).toBeCloseTo(one + 1001 / 60000, 2)
  await page.keyboard.press(',')
  await expect.poll(() => videoTime(page)).toBeCloseTo(one, 2)
  await page.keyboard.press(' ')
  await expect.poll(async () => (await videoState(page)).paused).toBe(false)
  await page.getByLabel('Velocidad').selectOption('1.5')
  expect((await videoState(page)).rate).toBe(1.5)
  // Bucle: nunca sale del intervalo.
  await page.getByLabel('Posición en el segmento').fill('14.6')
  await expect.poll(() => videoTime(page), { timeout: 5000, intervals: [50] }).toBeLessThan(12)
  await page.keyboard.press('l')
  await page.getByLabel('Posición en el segmento').fill('14.6')
  await expect.poll(async () => (await videoState(page)).paused).toBe(true)
  expect(await videoTime(page)).toBeGreaterThan(14.9)
  expect(await videoTime(page)).toBeLessThanOrEqual(15.01)
  await page.keyboard.press('l')
  await page.keyboard.press('d')
  await expect.poll(() => videoTime(page)).toBeGreaterThan(19.9)
  await expect(page.locator('.player-tag')).toHaveText('Carrera · Intento 2')
  await page.getByLabel('Margen').selectOption('1')
  await page.keyboard.press('r')
  await expect.poll(() => videoTime(page)).toBeLessThan(20)
  await page.getByLabel('Margen').selectOption('0')
  await page.keyboard.press('a')

  // Escribir una nota no puntúa; Espacio tras un clic no borra la decisión.
  await page.getByLabel('Observaciones de la habilidad').fill('nota 101 n')
  await expect(page.getByTestId('decided')).toHaveText('0 de 100')
  await page.getByRole('button', { name: 'Criterio 1, intento 1: cumple', exact: true }).click()
  await page.keyboard.press(' ')
  await expect(page.getByTestId('decided')).toHaveText('1 de 100')
  // No observable con motivo, y «otro» exige explicación.
  await page.getByRole('button', { name: 'Criterio 2, intento 1: no observable' }).click()
  await page.keyboard.press('2')
  await expect(page.locator('.criteria').getByText('Oclusión')).toBeVisible()
  await expect(page.getByLabel('Observaciones de la habilidad')).toHaveValue('nota 101 n')
  await page.getByRole('button', { name: 'Criterio 3, intento 1: no observable' }).click()
  await page.getByRole('button', { name: 'Otro motivo…' }).click()
  await expect(page.getByRole('button', { name: 'Guardar motivo' })).toBeDisabled()
  await page.getByLabel('Explique el motivo').fill('Reflejo')
  await page.getByRole('button', { name: 'Guardar motivo' }).click()
  await page.getByRole('button', { name: /Marcar instante/ }).click()
  await saved(page)

  // Recargar conserva todo; solo hay que volver a abrir la carpeta.
  await page.reload()
  await openFolder(page, FOLDER)
  await expect(page.getByTestId('decided')).toHaveText('3 de 100')
  await expect(page.getByLabel('Observaciones de la habilidad')).toHaveValue('nota 101 n')
  await expect(page.getByText('Otro motivo: Reflejo')).toBeVisible()

  // Corte de red: se conserva en el equipo aunque se cierre la página.
  await page.context().setOffline(true)
  await page.getByRole('button', { name: 'Criterio 4, intento 1: no cumple' }).click()
  await expect(page.getByTestId('save-status')).toHaveText('Sin conexión')
  const id = page.url()
  const second = await page.context().newPage()
  all.push(watch(second))
  page.on('dialog', (d) => void d.accept())
  await page.close({ runBeforeUnload: false })
  await second.context().setOffline(false)
  await second.goto(id)
  if (await second.getByLabel('Correo electrónico').isVisible().catch(() => false)) await login(second, 'rater1')
  await second.waitForLoadState('networkidle')
  if (await second.getByLabel('Correo electrónico').isVisible()) { await login(second, 'rater1'); await second.goto(id) }
  await openFolder(second, FOLDER)
  await expect(second.getByTestId('decided')).toHaveText('4 de 100')
  await saved(second)
  expect(await second.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('diana-tgmd3/pendientes')))).toEqual([])

  // Completa el resto con las 13 habilidades.
  for (let s = 0; s < 13; s += 1) {
    await second.locator('.skills button').nth(s).click()
    const empty = second.locator('.criteria td .choice:not(:has([aria-pressed="true"])) .d1')
    while (await empty.count() > 0) await empty.first().click()
  }
  await expect(second.getByTestId('decided')).toHaveText('100 de 100')
  await saved(second)
  await second.getByRole('button', { name: 'Revisar y enviar' }).click()
  // Sin puntajes antes de enviar.
  await expect(second.getByRole('dialog')).not.toContainText('/ 46')
  await second.getByRole('button', { name: 'Enviar evaluación' }).click()
  await expect(second.getByTestId('save-status')).toContainText('Enviada el')
  // Carrera tiene dos no observables: no computable; pelota sí.
  await expect(second.getByTestId('total')).toHaveText('— / 100')
  const rows = await csvOf(second, 'CSV por criterio')
  expect(rows).toHaveLength(100)
  expect(rows.filter((r) => r.decision === 'NO').map((r) => r.reason).sort()).toEqual(['occluded', 'other'])
  expect(rows.filter((r) => r.decision === '0')).toHaveLength(1)
  expect(rows[0]).toMatchObject({ campaign_id: 'SYN', video_id: 'SYN_0001', evaluator_id: 'E01', start_sec: '10', end_sec: '15', status: 'submitted' })
  const skills = await csvOf(second, 'CSV por habilidad')
  expect(skills[0]).toMatchObject({ action: 'run', raw_score: 'NA', trial_2_score: '4' })
  expect(skills[1]).toMatchObject({ action: 'gallop', raw_score: '8' })
})

test('segundo evaluador: 100 puntos con teclado, cegamiento y caso con intentos elegidos', async ({ browser }) => {
  const page = await session(browser, 'rater2')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await openFolder(page, FOLDER)
  await page.getByRole('link', { name: 'Evaluar' }).click()
  // Mantener pulsada una tecla de puntuación solo cuenta una vez.
  await expect(page.locator('.criteria .d1').first()).toBeEnabled()
  for (let i = 0; i < 4; i += 1) await page.keyboard.down('1')
  await page.keyboard.up('1')
  await expect(page.getByTestId('decided')).toHaveText('1 de 100')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Backspace')
  await scoreAll(page)
  await page.getByRole('button', { name: 'Revisar y enviar' }).click()
  await page.getByRole('button', { name: 'Enviar evaluación' }).click()
  await expect(page.getByTestId('total')).toHaveText('100 / 100')
  await page.goto('/evaluar/SYN__SYN_0001__v1__rater1')
  await expect(page.getByRole('alert')).toContainText('no tiene permiso')
  await page.goto('/campanas/SYN')
  await expect(page.getByRole('heading', { name: 'Mis evaluaciones' })).toBeVisible()
})

test('conflicto: dos sesiones del mismo evaluador no se sobrescriben', async ({ browser }) => {
  const [a, b] = [await session(browser, 'rater1'), await session(browser, 'rater1')]
  for (const p of [a, b]) {
    await openFolder(p, FOLDER)
    await p.getByRole('row', { name: /SYN_0002/ }).getByRole('link').click()
    await expect(p.getByTestId('decided')).toHaveText('0 de 100')
  }
  const cell = (p: Page, what: string) => p.getByRole('button', { name: `Criterio 1, intento 1: ${what}`, exact: true })
  await cell(a, 'cumple').click()
  await saved(a)
  await cell(b, 'no cumple').click()
  await expect(b.getByRole('dialog', { name: 'Conflicto de versión' })).toBeVisible()
  await b.getByRole('button', { name: 'Usar 1' }).click()
  await expect(cell(b, 'cumple')).toHaveAttribute('aria-pressed', 'true')
  await saved(b)
  // Los intentos elegidos por supervisión son las repeticiones 1 y 3.
  await b.locator('.skills button', { hasText: 'Patear' }).click()
  await b.keyboard.press('d')
  await expect(b.locator('.player-times .right')).toContainText('3:50.00')
})

test('misma evaluación en dos pestañas: la segunda es de solo lectura', async ({ browser }) => {
  const page = await session(browser, 'rater1')
  await openFolder(page, FOLDER)
  await page.getByRole('row', { name: /SYN_0002/ }).getByRole('link').click()
  await expect(page.getByTestId('decided')).toHaveText('1 de 100')
  const other = await page.context().newPage()
  await other.goto('/')
  if (await other.getByLabel('Contraseña').isVisible({ timeout: 3000 }).catch(() => false)) await login(other, 'rater1')
  await other.waitForLoadState('networkidle')
  if (await other.getByLabel('Contraseña').isVisible()) await login(other, 'rater1')
  await openFolder(other, FOLDER)
  await other.getByRole('row', { name: /SYN_0002/ }).getByRole('link').click()
  await expect(other.getByText('abierta en otra pestaña')).toBeVisible()
  await expect(other.getByRole('button', { name: 'Criterio 2, intento 1: cumple', exact: true })).toBeDisabled()
  await page.close()
  await expect(other.getByRole('button', { name: 'Criterio 2, intento 1: cumple', exact: true })).toBeEnabled()
})

test('adjudicación: discrepancias, justificación y cierre', async ({ browser }) => {
  const page = await session(browser, 'adj1')
  await page.getByRole('link', { name: 'SYN' }).click()
  await page.getByRole('link', { name: 'Adjudicar', exact: true }).click()
  await openFolder(page, FOLDER)
  await expect(page.getByText('3 discrepancias de 100 casillas')).toBeVisible()
  await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)
  const close = page.getByRole('button', { name: 'Cerrar adjudicación' })
  for (let i = 0; i < 3; i += 1) {
    await expect(close).toBeDisabled()
    await page.locator('.slot-list button').nth(i).click()
    await page.getByRole('button', { name: '1 · Cumple' }).click()
    await page.getByLabel(/Justificación/).fill('Visible en el segundo ciclo')
  }
  page.once('dialog', (d) => void d.accept())
  await close.click()
  await expect(page.getByText('Adjudicación cerrada')).toBeVisible()
  await expect(page.getByTestId('total')).toHaveText('100 / 100')
})

test('supervisión: progreso, exportación consolidada, reapertura y versión nueva', async ({ browser }) => {
  const page = await session(browser, 'sup1')
  await page.getByRole('link', { name: 'SYN' }).click()
  await expect(page.locator('.facts')).toContainText('2 de 3 (67 %)')
  await page.getByRole('button', { name: 'Resultados' }).click()
  await page.getByRole('button', { name: 'Cargar resultados' }).click()
  await expect(page.getByRole('button', { name: 'Vigentes (2)' })).toBeVisible()
  expect(await csvOf(page, 'CSV por criterio')).toHaveLength(200)
  const people = await csvOf(page, 'CSV por participante')
  expect(people.map((r) => [r.record_type, r.evaluator_id, r.total_score, r.is_current])).toEqual([['evaluation', 'E01', 'NA', '1'], ['evaluation', 'E02', '100', '1']])
  await page.getByRole('button', { name: 'Adjudicados (1)' }).click()
  expect(await csvOf(page, 'CSV por criterio')).toHaveLength(100)
  expect((await csvOf(page, 'CSV por participante')).map((r) => [r.record_type, r.evaluator_id, r.total_score])).toEqual([['adjudication', 'ADJ01', '100']])
  await page.getByRole('button', { name: 'Vigentes (2)' }).click()
  const pairs = await csvOf(page, 'CSV de pares de evaluadores')
  expect([pairs.length, pairs.filter((r) => r.agree === '0').length]).toEqual([100, 3])

  await page.getByRole('button', { name: 'Asignaciones', exact: true }).click()
  await page.getByRole('row', { name: /SYN_0001.*E02/ }).getByRole('button', { name: 'Reabrir' }).click()
  await page.getByLabel('Motivo').fill('Revisar carrera')
  await page.getByRole('button', { name: 'Reabrir evaluación' }).click()
  await expect(page.getByRole('row', { name: /SYN_0001.*E02/ })).toContainText('Reabierta · revisión 2')

  await page.getByRole('button', { name: 'Participantes', exact: true }).click()
  await page.getByRole('row', { name: /SYN_0002/ }).getByRole('button', { name: 'Crear versión nueva' }).click()
  await page.getByLabel('Motivo').fill('Pareja equivocada')
  await page.getByRole('dialog').getByRole('button', { name: 'Crear versión nueva' }).click()
  await expect(page.getByRole('row', { name: /SYN_0002 · versión 2/ })).toContainText('Por elegir en 1 habilidad')
  await page.getByRole('button', { name: 'Registro', exact: true }).click()
  await expect(page.getByText('Caso sustituido')).toBeVisible()
  await expect(page.getByText('Evaluación reabierta')).toBeVisible()
})

test('evaluación reabierta: copia editable y original intacta', async ({ browser }) => {
  const page = await session(browser, 'rater2')
  await openFolder(page, FOLDER)
  await page.getByRole('link', { name: 'Evaluar' }).click()
  await expect(page.getByText('Evaluación reabierta (revisión 2): Revisar carrera')).toBeVisible()
  await expect(page.getByTestId('decided')).toHaveText('100 de 100')
  await page.getByRole('button', { name: 'Criterio 1, intento 1: no cumple' }).click()
  await saved(page)
  await page.getByRole('button', { name: 'Revisar y enviar' }).click()
  await page.getByRole('button', { name: 'Enviar evaluación' }).click()
  await expect(page.getByTestId('total')).toHaveText('99 / 100')
  const sup = await session(browser, 'sup1')
  await sup.goto('/campanas/SYN?ver=resultados')
  await sup.getByRole('button', { name: 'Cargar resultados' }).click()
  await expect(sup.getByRole('button', { name: 'Vigentes (2)' })).toBeVisible()
  const now = await csvOf(sup, 'CSV por participante')
  // La adjudicación anterior dejó de ser vigente al reabrir una de sus fuentes.
  await sup.getByRole('button', { name: 'Históricos (2)' }).click()
  const old = await csvOf(sup, 'CSV por participante')
  const e02 = [...old, ...now].filter((r) => r.evaluator_id === 'E02').map((r) => [r.evaluation_revision, r.total_score])
  expect(e02).toEqual([['1', '100'], ['2', '99']])
  expect(old.map((r) => [r.record_type, r.not_current_reason])).toEqual([['adjudication', 'sources_changed'], ['evaluation', 'revision_replaced']])
})

test('campaña donde elige el primer evaluador: confirma los intentos y puntúa', async ({ browser }) => {
  const sup = await session(browser, 'sup1')
  await sup.getByRole('button', { name: 'Crear campaña' }).click()
  await sup.getByLabel('Código').fill('SYN-R')
  await sup.getByLabel('Nombre').fill('Elige evaluador')
  await sup.getByLabel(/El primer evaluador asignado/).check()
  await sup.getByRole('dialog').getByRole('button', { name: 'Crear campaña' }).click()
  await sup.getByRole('link', { name: 'SYN-R' }).click()
  await openFolder(sup, FOLDER)
  await registerAll(sup, 2)
  await sup.getByLabel('Seleccionar SYN_0002').check()
  await sup.getByRole('combobox', { name: 'Evaluador' }).selectOption('rater1')
  await sup.getByRole('button', { name: 'Asignar 1' }).click()
  await expect(sup.getByText('E01 recibió 1')).toBeVisible()
  const page = await session(browser, 'rater1')
  await openFolder(page, FOLDER)
  await page.getByRole('row', { name: /SYN_0002\s*SYN-R/ }).getByRole('link').click()
  await expect(page.getByText('Elija los intentos antes de evaluar')).toBeVisible()
  await page.locator('.attempts input[type=checkbox]').nth(1).check()
  await page.locator('.attempts input[type=checkbox]').nth(2).check()
  await page.getByLabel('Papel de la repetición 1').selectOption('practice')
  await page.getByRole('button', { name: 'Confirmar intentos' }).click()
  await scoreAll(page)
  await sup.getByRole('button', { name: 'Actualizar', exact: true }).click()
  await expect(sup.getByRole('row', { name: /SYN_0002/ })).toContainText('Confirmada por evaluador')
})

test('cerrar sesión con cambios sin sincronizar pide decidir', async ({ browser }) => {
  const page = await session(browser, 'rater1')
  await openFolder(page, FOLDER)
  await page.getByRole('row', { name: /SYN_0002\s*SYN-R/ }).getByRole('link').click()
  await expect(page.locator('.criteria .d0').first()).toBeEnabled()
  await page.context().setOffline(true)
  await page.locator('.criteria .d0').first().click()
  await expect(page.getByTestId('save-status')).toHaveText('Sin conexión')
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await page.getByRole('button', { name: 'Borrarlas y salir' }).click()
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeVisible()
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('diana-tgmd3')))).toEqual([])
})

test('un CSV modificado bloquea la evaluación sin mezclar respuestas', async ({ browser }) => {
  const page = await session(browser, 'rater2')
  const csv = readFileSync(join(FOLDER, 'SYN_0001.csv'), 'utf8').replace('"15"', '"15.2"')
  await page.getByTestId('files-input').setInputFiles([
    { name: 'SYN_0001.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) },
    { name: 'SYN_0001.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') },
  ])
  await page.getByRole('button', { name: /Enviadas/ }).click()
  await expect(page.getByText('CSV distinto al registrado')).toBeVisible()
  await page.getByTestId('files-input').setInputFiles([
    { name: 'SYN_0001.csv', mimeType: 'text/csv', buffer: readFileSync(join(FOLDER, 'SYN_0001.csv')) },
    { name: 'SYN_0001.mp4', mimeType: 'video/mp4', buffer: Buffer.from('otro video') },
  ])
  await page.getByRole('link', { name: 'Ver' }).click()
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await expect(page.getByTestId('video')).toHaveCount(0)
})

test('diseño: sin desplazamiento horizontal y criterios visibles', async ({ browser }) => {
  const page = await session(browser, 'rater2')
  await openFolder(page, FOLDER)
  await page.getByRole('button', { name: /Enviadas/ }).click()
  await page.getByRole('link', { name: 'Ver' }).click()
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await expect(page.getByTestId('video')).toBeVisible()
  await page.locator('.skills button').nth(6).click()
  // Cambiar de intento no mueve los botones de puntuación.
  const place = async () => JSON.stringify(await page.locator('.criteria .d1').evaluateAll((all) => all.map((b) => { const r = b.getBoundingClientRect(); return [r.x, r.y, r.width] })))
  const before = await place()
  await page.keyboard.press('d')
  await expect(page.locator('.player-tag')).toContainText('Intento 2')
  expect(await place()).toBe(before)
  // Ningún nombre de habilidad queda cortado a 1366 px.
  expect(await page.locator('.skills span:first-child').evaluateAll((all) => all.filter((x) => x.scrollWidth > x.clientWidth).length)).toBe(0)
  for (const [width, height] of [[1366, 768], [1440, 900], [1920, 1080], [1024, 768], [820, 1180]]) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}`).toBeLessThanOrEqual(0)
    if (width >= 1366) {
      expect((await page.locator('.criteria').boundingBox())!.y + (await page.locator('.criteria').boundingBox())!.height, `${width} criterios`).toBeLessThanOrEqual(height)
      expect((await page.locator('.player-times').boundingBox())!.y, `${width} controles`).toBeLessThan(height)
    }
  }
  if (process.env.DIANA_SHOTS) {
    for (const [w, h] of [[1366, 768], [1920, 1080], [820, 1180]]) { await page.setViewportSize({ width: w, height: h }); await page.screenshot({ path: join(process.env.DIANA_SHOTS, `eval_${w}.png`) }) }
  }
})

test('privacidad: solo Auth y Firestore, sin video, CSV ni rutas; consola limpia', () => {
  const requests = all.flatMap((w) => w.requests)
  expect(new Set(requests.map((r) => new URL(r.url).origin))).toEqual(new Set(['http://127.0.0.1:4174', 'http://127.0.0.1:9199', 'http://127.0.0.1:8180']))
  const sent = requests.filter((r) => r.bytes > 0)
  expect(sent.length).toBeGreaterThan(50)
  expect(sent.every((r) => !r.url.startsWith('http://127.0.0.1:4174'))).toBe(true)
  expect(Math.max(...sent.map((r) => r.bytes))).toBeLessThan(60_000)
  for (const r of sent) {
    expect(r.body).not.toMatch(/ftyp|moov|mdat/)
    expect(r.body).not.toMatch(/source_id,action|\.mp4|\.csv/)
    expect(r.body).not.toMatch(/\/home\/|[A-Z]:\\|webkitRelativePath/)
  }
  // Los 403 esperados (cegamiento, acceso ajeno) y el corte de red simulado.
  const unexpected = all.flatMap((w) => w.errors).filter((e) => !/403|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|HTTP error has no status/.test(e))
  expect(unexpected).toEqual([])
})
