// Prueba integral de aceptación (escenarios A–G) y regresiones de la segunda
// iteración. Todo es sintético y ocurre en los emuladores.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { parseCsv } from '../../src/domain/segmentation/csv.ts'
import { reset, seed } from '../../scripts/seed-emulator.mjs'
import { accessible, login, logout, openFolder, registerAll, saved, videoState, watch } from './helpers.ts'
import { SYNTHETIC } from './setup.ts'

const FOLDER = join(SYNTHETIC, 'Piloto')
test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => { await reset(); await seed() })
const all: ReturnType<typeof watch>[] = []

async function open(context: BrowserContext, user: string): Promise<Page> {
  const page = await context.newPage()
  all.push(watch(page))
  await login(page, user)
  return page
}
const session = async (browser: Browser, user: string) => open(await browser.newContext({ acceptDownloads: true }), user)
const table = (text: string) => { const [h, ...rows] = parseCsv(text); return rows.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]]))) }
const row = (page: Page, id: string) => page.getByRole('row', { name: new RegExp(id) })
async function download(page: Page, button: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button, exact: true }).click()])
  return { name: file.suggestedFilename(), path: await file.path() }
}
async function evaluate(page: Page, id: string) {
  if (!(await page.getByText(/pares listos/).isVisible())) await openFolder(page, FOLDER)
  await row(page, id).getByRole('link').click()
  await expect(page.locator('.criteria .d1').first()).toBeEnabled()
}
/** Puntúa con teclado; `zeros` son las posiciones que reciben 0. */
async function score(page: Page, zeros: number[] = []) {
  let n = 0
  for (let s = 0; s < 13; s += 1) {
    const cells = await page.locator('.criteria td .choice').count()
    for (let i = 0; i < cells; i += 1) await page.keyboard.press(zeros.includes(n++) ? '0' : '1')
    if (s < 12) await page.keyboard.press('PageDown')
  }
  await expect(page.getByTestId('decided')).toHaveText('100 de 100')
}
async function submit(page: Page) {
  await saved(page)
  await page.getByRole('button', { name: 'Revisar y enviar' }).click()
  await page.getByRole('button', { name: 'Enviar evaluación' }).click()
  await expect(page.getByTestId('save-status')).toContainText('Enviada')
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click()
  await page.getByRole('button', { name: /Mis evaluaciones/ }).click()
}
const tab = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const adjudicator = async (browser: Browser) => { const p = await session(browser, 'adj1'); await p.getByRole('link', { name: 'PILOTO' }).click(); return p }

test('A y B. Subconjunto de la carpeta, lateralidad, cola de selección y asignación', async ({ browser }) => {
  const page = await session(browser, 'sup1')
  await page.getByRole('button', { name: 'Crear campaña' }).click()
  await page.getByLabel('Código').fill('PILOTO')
  await page.getByLabel('Nombre').fill('Prueba piloto')
  await expect(page.getByLabel(/Un supervisor, antes de evaluar/)).toBeChecked()
  await page.getByRole('dialog').getByRole('button', { name: 'Crear campaña' }).click()
  await page.getByRole('link', { name: 'PILOTO' }).click()
  await openFolder(page, FOLDER)
  const picker = page.getByRole('region', { name: 'Registrar participantes' })
  await expect(picker.getByRole('button', { name: 'Directos (4)' })).toBeVisible()
  await expect(picker.getByRole('button', { name: 'Registrar 0' })).toBeDisabled()
  await picker.getByRole('button', { name: 'Con intentos por elegir (2)' }).click()
  await picker.getByRole('button', { name: 'Marcar los visibles' }).click()
  await picker.getByRole('button', { name: 'Todos (6)' }).click()
  await picker.getByLabel('Buscar en la carpeta').fill('p_01')
  await expect(picker.getByRole('checkbox')).toHaveCount(1)
  await picker.getByRole('checkbox').check()
  await picker.getByLabel('Buscar en la carpeta').fill('')
  await expect(picker.getByRole('checkbox')).toHaveCount(6)
  await picker.getByRole('button', { name: 'Registrar 3' }).click()
  await expect(page.getByText('Se registraron 3 participantes')).toBeVisible()
  await expect(page.locator('.data tbody tr')).toHaveCount(3)
  await expect(picker.getByText('3 participantes nuevos')).toBeVisible()

  await tab(page, 'Preparación')
  await expect(page.getByTestId('selection-progress')).toContainText('0 de 3 selecciones confirmadas (0 %)')
  await row(page, 'P_01').getByRole('button', { name: 'Registrar' }).click()
  await page.getByRole('combobox', { name: 'Mano preferida', exact: true }).selectOption('right')
  await expect(page.getByRole('button', { name: 'Guardar lateralidad' })).toBeDisabled()
  await page.getByLabel('Fuente: Mano preferida').selectOption('original_record')
  await page.getByRole('combobox', { name: 'Pie preferido', exact: true }).selectOption('not_established')
  await page.getByLabel('Fuente: Pie preferido').selectOption('documented_observation')
  await accessible(page, 'lateralidad')
  await page.getByRole('button', { name: 'Guardar lateralidad' }).click()
  await expect(row(page, 'P_01')).toContainText('derecha')
  await expect(row(page, 'P_01')).toContainText('no establecido')

  await page.getByRole('link', { name: 'Elegir intentos: empezar' }).click()
  await expect(page.getByTestId('queue')).toContainText('0 de 2')
  const boxes = page.locator('.attempts input[type=checkbox]')
  await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)
  await boxes.nth(1).check()
  await boxes.nth(2).check()
  await page.getByLabel('Papel de la repetición 1').selectOption('practice')
  await accessible(page, 'elección de intentos')
  await page.getByRole('button', { name: 'Confirmar y seguir' }).click()
  // Pasa sola al siguiente caso pendiente, con sus dos habilidades.
  await expect(page.getByTestId('queue')).toContainText('1 de 2')
  await expect(page.locator('.work-top strong')).toHaveText('P_06')
  await expect(page.locator('.skills button')).toHaveCount(2)
  for (let i = 0; i < 2; i += 1) {
    await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)
    await boxes.nth(0).check()
    await boxes.nth(1).check()
    await page.getByLabel('Papel de la repetición 3').selectOption('additional')
    if (i === 0) await page.getByRole('button', { name: 'Siguiente pendiente' }).click()
  }
  await page.getByRole('button', { name: 'Confirmar intentos' }).click()
  await expect(page.getByTestId('selection-progress')).toContainText('3 de 3 selecciones confirmadas (100 %)')

  await tab(page, 'Participantes')
  for (const rater of ['rater1', 'rater2']) {
    await page.getByRole('button', { name: 'Seleccionar todos' }).click()
    await page.getByRole('combobox', { name: 'Evaluador' }).selectOption(rater)
    await page.getByRole('button', { name: 'Asignar 3' }).click()
    await expect(page.getByText(/recibió 3 participantes/)).toBeVisible()
  }
  await expect(page.locator('.facts')).toContainText('0 de 6')
})

test('B. No se eligen intentos sobre tiempos que no caben en el video', async ({ browser }) => {
  const page = await session(browser, 'sup1')
  await page.getByRole('button', { name: 'Crear campaña' }).click()
  await page.getByLabel('Código').fill('CORTO')
  await page.getByLabel('Nombre').fill('Tiempos incorrectos')
  await page.getByRole('dialog').getByRole('button', { name: 'Crear campaña' }).click()
  await page.getByRole('link', { name: 'CORTO' }).click()
  await openFolder(page, join(SYNTHETIC, 'Corto'))
  await registerAll(page, 1)
  await page.getByRole('link', { name: 'Elegir intentos' }).click()
  await expect(page.getByText(/El segmento \d+ termina en .+ y el video dura/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Confirmar intentos' })).toBeDisabled()
})

test('C y D. Dos evaluaciones independientes sobre los mismos intentos, con lateralidad visible solo donde importa', async ({ browser }) => {
  const [a, b] = [await session(browser, 'rater1'), await session(browser, 'rater2')]
  await expect(b.getByText('E01')).toHaveCount(0)
  await openFolder(a, FOLDER)
  const times: string[][] = [[], []]
  for (const [i, p] of [a, b].entries()) {
    await evaluate(p, 'P_05')
    await p.locator('.skills button', { hasText: 'Patear' }).click()
    for (const key of ['a', 'd']) { await p.keyboard.press(key); times[i].push(await p.locator('.player-times .right').innerText()) }
    await p.locator('.skills button').first().click()
  }
  expect(times[0]).toEqual(times[1])
  expect(times[0][0]).not.toBe(times[0][1])
  // Las repeticiones 2 y 3, no la 1 descartada como práctica.
  expect(times[0].join()).toContain('3:40.00')
  expect(times[0].join()).toContain('3:50.00')
  for (const [p, zeros] of [[a, []], [b, [3]]] as const) { await score(p, [...zeros]); await submit(p) }

  // P_01: lateralidad y tres discrepancias.
  await evaluate(a, 'P_01')
  await expect(a.getByTestId('laterality')).toHaveCount(0)
  await a.locator('.skills button', { hasText: 'Golpe 2 manos' }).click()
  await expect(a.getByTestId('laterality')).toContainText('Mano preferida: derecha')
  await expect(a.getByTestId('laterality')).toContainText('Pie preferido: no establecido')
  await a.keyboard.press('h')
  await a.keyboard.press('h')
  await a.locator('.skills button', { hasText: 'lateral' }).click()
  await expect(a.getByTestId('laterality')).toContainText('Dirección preferida: sin registro')
  await a.locator('.skills button').first().click()
  await score(a, [0, 1])
  await a.getByRole('button', { name: 'Criterio 1, intento 2: no observable' }).click()
  await a.keyboard.press('1')
  await a.getByRole('button', { name: 'Revisar y enviar' }).click()
  await a.getByText('1 casilla no observable').isVisible()
  await accessible(a, 'revisión previa')
  await a.getByRole('dialog').getByRole('button', { name: /criterio 1, intento 2/ }).click()
  await expect(a.locator('.criteria td.current')).toHaveCount(1)
  await submit(a)
  await evaluate(b, 'P_01'); await score(b); await submit(b)
  // P_06: acuerdo total.
  for (const p of [a, b]) { await evaluate(p, 'P_06'); await score(p); await submit(p) }
})

test('E. Sin material verificado no se puede adjudicar', async ({ browser }) => {
  const page = await adjudicator(browser)
  await expect(page.getByRole('link', { name: 'Adjudicar', exact: true })).toHaveCount(3)
  await row(page, 'P_01').getByRole('link').click()
  const [one, close, material] = [page.getByRole('button', { name: '1 · Cumple' }), page.getByRole('button', { name: 'Cerrar adjudicación' }), page.getByTestId('material')]
  const locked = async (message: string | RegExp) => {
    await expect(page.getByText(message).first()).toBeVisible()
    await expect(one).toBeDisabled()
    await expect(page.getByLabel(/Justificación/)).toBeDisabled()
    await expect(close).toBeDisabled()
  }
  await expect(page.getByText('discrepancias de 100 casillas')).toBeVisible()
  await locked(/Seleccione la carpeta de videos para continuar/)

  // Carpeta de trabajo que se puede alterar.
  const temp = mkdtempSync(join(SYNTHETIC, 'tmp-'))
  const file = (ext: string) => join(temp, `P_01.${ext}`)
  const put = () => { for (const ext of ['mp4', 'csv']) copyFileSync(join(FOLDER, `P_01.${ext}`), file(ext)) }
  const pick = () => page.getByTestId('files-input').setInputFiles([file('mp4'), file('csv')])
  try {
    put(); writeFileSync(file('csv'), readFileSync(file('csv'), 'utf8').replace('"15"', '"15.2"')); await pick()
    await locked(/La segmentación ha cambiado/)
    put(); writeFileSync(file('mp4'), 'otro video'); await pick()
    await locked(/El video no corresponde a la evaluación registrada/)
    put(); writeFileSync(file('csv'), readFileSync(file('csv'), 'utf8').split('\n').slice(0, -3).join('\n')); await pick()
    await locked(/La segmentación ha cambiado/)

    put(); await pick()
    await expect(material).toHaveText('Material audiovisual verificado.')
    await expect(one).toBeEnabled()
    await expect(close).toBeDisabled()
    await accessible(page, 'adjudicación')
    const slots = page.locator('.slot-list button')
    const total = await slots.count()
    expect(total).toBe(3)
    for (let i = 0; i < total; i += 1) { await slots.nth(i).click(); await one.click(); await page.getByLabel(/Justificación/).fill('Se ve en el segundo ciclo') }
    await expect(close).toBeEnabled()
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(page.getByText('Guardado', { exact: true })).toBeVisible()

    // El archivo cambia en disco después de verificarlo.
    writeFileSync(file('mp4'), 'cambiado durante la sesión')
    page.on('dialog', (d) => void d.accept())
    await close.click()
    await expect(page.getByText(/cambiaron durante la sesión|cambió o dejó de estar disponible/).first()).toBeVisible()
    await expect(page.getByText('Adjudicación cerrada')).toHaveCount(0)
    await expect(one).toBeDisabled()
    put(); await pick()
    await expect(material).toHaveText('Material audiovisual verificado.')
    await close.click()
    await expect(page.getByText('Adjudicación cerrada')).toBeVisible()
  } finally { rmSync(temp, { recursive: true, force: true }) }

  // Acuerdo total: se cierra sin abrir ningún video, pero no se puede cambiar un acuerdo.
  const other = await adjudicator(browser)
  await row(other, 'P_06').getByRole('link').click()
  await expect(other.getByText('Los evaluadores coinciden en todo')).toBeVisible()
  await expect(other.getByRole('button', { name: '0 · No cumple' })).toBeDisabled()
  other.on('dialog', (d) => void d.accept())
  await other.getByRole('button', { name: 'Cerrar adjudicación' }).click()
  await expect(other.getByText('Adjudicación cerrada')).toBeVisible()
})

test('F. Sustituir a B por C abre otra adjudicación y conserva la anterior', async ({ browser }) => {
  const sup = await session(browser, 'sup1')
  await sup.goto('/campanas/PILOTO?ver=asignaciones')
  await row(sup, 'P_01.*E02').getByRole('button', { name: 'Retirar' }).click()
  await sup.getByLabel('Motivo').fill('Sustitución')
  await sup.getByRole('button', { name: 'Retirar asignación' }).click()
  await expect(row(sup, 'P_01.*E02')).toContainText('Retirada')
  await tab(sup, 'Participantes')
  await sup.getByLabel('Seleccionar P_01').check()
  await sup.getByRole('combobox', { name: 'Evaluador' }).selectOption('rater3')
  await sup.getByRole('button', { name: 'Asignar 1' }).click()
  await expect(sup.getByText('E05 recibió 1')).toBeVisible()

  // Con C pendiente no hay nada que adjudicar y la anterior ya no es vigente.
  const adj = await adjudicator(browser)
  await expect(adj.getByText('1 adjudicación histórica')).toBeVisible()
  await expect(adj.getByText('Cambiaron las evaluaciones de origen')).toBeVisible()
  await expect(adj.getByRole('link', { name: 'Adjudicar', exact: true })).toHaveCount(1) // P_05

  const c = await session(browser, 'rater3')
  await evaluate(c, 'P_01'); await score(c, [5]); await submit(c)

  await adj.reload()
  await adj.locator('table').first().getByRole('row', { name: /P_01/ }).getByRole('link', { name: 'Adjudicar' }).click()
  // Regresión: 0.1.0 abría aquí la adjudicación cerrada de A y B.
  await expect(adj.getByText('4 discrepancias de 100 casillas')).toBeVisible()
  await expect(adj.getByText('Adjudicación cerrada')).toHaveCount(0)
  await expect(adj.getByText('Por decidir: 4')).toBeVisible()

  await adj.goto('/campanas/PILOTO?ver=adjudicacion')
  await adj.getByRole('link', { name: 'Consultar' }).click()
  await expect(adj.getByText('Registro histórico, solo consulta')).toBeVisible()
  await expect(adj.getByText('3 discrepancias de 100 casillas')).toBeVisible()
  await expect(adj.getByRole('button', { name: 'Cerrar adjudicación' })).toHaveCount(0)
  await expect(adj.getByRole('button', { name: '1 · Cumple' })).toBeDisabled()
})

test('F. Una adjudicación abierta deja de poder guardarse si reabren una de sus fuentes', async ({ browser }) => {
  const adj = await adjudicator(browser)
  await row(adj, 'P_05').getByRole('link').click()
  await openFolder(adj, FOLDER)
  await adj.getByRole('button', { name: '1 · Cumple' }).click()
  await adj.getByLabel(/Justificación/).fill('Visible')
  const sup = await session(browser, 'sup1')
  await sup.goto('/campanas/PILOTO?ver=asignaciones')
  await row(sup, 'P_05.*E01').getByRole('button', { name: 'Reabrir' }).click()
  await sup.getByLabel('Motivo').fill('Revisar')
  await sup.getByRole('button', { name: 'Reabrir evaluación' }).click()
  await expect(row(sup, 'P_05.*E01')).toContainText('revisión 2')
  await adj.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(adj.getByText('ya no es vigente')).toBeVisible()
})

test('F. Resultados: vigentes, adjudicados e históricos sin mezclar, y siempre con datos frescos', async ({ browser }) => {
  const page = await session(browser, 'sup1')
  await page.goto('/campanas/PILOTO?ver=resultados')
  await page.getByRole('button', { name: 'Cargar resultados' }).click()
  // Vigentes: P_01 (A, C), P_05 (B), P_06 (A, B). A reabrió P_05.
  await expect(page.getByRole('button', { name: 'Vigentes (5)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Adjudicados (1)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Históricos (3)' })).toBeVisible()
  await expect(page.getByTestId('consistency')).toContainText('sin todas sus evaluaciones enviadas: P_05')
  await expect(page.getByTestId('consistency')).toContainText('discrepancias sin adjudicación vigente: P_01')
  await accessible(page, 'resultados')

  // Otra sesión retira a B de P_06 sin que esta pantalla se entere.
  const other = await session(browser, 'admin1')
  const withdraw = async (who: string) => {
    await other.goto('/campanas/PILOTO?ver=asignaciones')
    await row(other, who).getByRole('button', { name: 'Retirar' }).click()
    await other.getByLabel('Motivo').fill('Prueba')
    await other.getByRole('button', { name: 'Retirar asignación' }).click()
    await expect(row(other, who)).toContainText('Retirada')
  }
  await withdraw('P_06.*E02')
  const file = await download(page, 'CSV por participante')
  const rows = table(readFileSync(file.path, 'utf8'))
  expect(rows.map((r) => `${r.video_id}/${r.evaluator_id}`)).toEqual(['P_01/E01', 'P_01/E05', 'P_05/E02', 'P_06/E01'])
  expect(rows.every((r) => r.is_current === '1' && r.application_version.startsWith('0.') && r.exported_at !== 'NA')).toBe(true)
  expect(rows.every((r) => Number(r.active_sec) > 0 && Number(r.active_sec) <= Number(r.elapsed_sec) + 2)).toBe(true)
  await expect(page.getByText('La campaña cambió desde la última lectura')).toBeVisible()
  // La adjudicación de P_06 perdió a una de sus fuentes.
  await expect(page.getByRole('button', { name: 'Adjudicados (0)' })).toBeVisible()

  // Cambio en plena generación: se detecta y se repite la lectura.
  let changed = false
  await page.route(/runQuery/i, async (route) => {
    if (!changed && route.request().postData()?.includes('"evaluations"')) { changed = true; await withdraw('P_05.*E02') }
    await route.continue()
  })
  const again = table(readFileSync((await download(page, 'CSV por participante')).path, 'utf8'))
  expect(changed).toBe(true)
  expect(again.map((r) => `${r.video_id}/${r.evaluator_id}`)).toEqual(['P_01/E01', 'P_01/E05', 'P_06/E01'])

  const zip = await download(page, 'Exportar todo (ZIP)')
  const out = mkdtempSync(join(SYNTHETIC, 'zip-'))
  try {
    execFileSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])', zip.path, out])
    const read = (name: string) => readFileSync(join(out, name), 'utf8')
    const about = JSON.parse(read('manifiesto.json'))
    expect(about.counts).toMatchObject({ participants: 3, current_evaluations: 3, current_adjudications: 0, historical_records: 6 })
    const current = table(read('vigentes/criterios.csv'))
    expect(current).toHaveLength(300)
    expect(table(read('historicos/participantes.csv')).every((r) => r.is_current === '0' && r.not_current_reason !== 'NA')).toBe(true)
    const json = JSON.parse(read('vigentes/registros.json')).records as { record_id: string; decisions: Record<string, string> }[]
    for (const r of current) {
      const stored = json.find((j) => j.record_id === r.record_id)!.decisions[`${r.criterion_id}__t${r.trial}`]
      expect(stored).toBe(r.decision === 'NO' ? `NO:${r.reason}` : r.decision)
    }
    expect(current.filter((r) => r.video_id === 'P_01' && r.criterion_id === 'strike_two_hands__c1').map((r) => [r.laterality_reference, r.laterality_status])).toEqual(Array(4).fill(['right', 'available']))
    expect(table(read('vigentes/pares.csv'))).toHaveLength(100)
    expect(table(read('asignaciones.csv'))).toHaveLength(7)
  } finally { mkdirSync(out, { recursive: true }); rmSync(out, { recursive: true, force: true }) }
})

test('guardado: sin almacenamiento local lo dice, avisa al salir y ofrece respaldo', async ({ browser }) => {
  const context = await browser.newContext({ acceptDownloads: true })
  await context.addInitScript(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (k: string, v: string) { if (k.startsWith('diana-tgmd3')) throw new DOMException('cuota', 'QuotaExceededError'); original.call(this, k, v) }
  })
  const page = await open(context, 'rater1')
  await evaluate(page, 'P_05')
  await expect(page.getByTestId('unprotected')).toContainText('Recuperación local no disponible')
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Criterio 1, intento 1: no cumple' }).click()
  await expect(page.getByTestId('save-status')).toHaveText('Recuperación local no disponible')
  await expect(page.getByTestId('unprotected')).toContainText('1 cambios solo en memoria')
  await page.getByRole('button', { name: /Mis evaluaciones/ }).click()
  await expect(page.getByRole('dialog')).toContainText('solo están en esta pestaña')
  await page.getByRole('button', { name: 'Seguir aquí' }).click()
  const backup = await download(page, 'Descargar respaldo')
  expect(JSON.parse(readFileSync(backup.path, 'utf8')).pending).toEqual([{ field: 'decisions', key: 'run__c1__t1', value: '0', base: '1' }])
  await context.setOffline(false)
  await saved(page)
})

test('guardado: lo pendiente de un usuario no aparece a otro y se recupera al volver', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await open(context, 'rater1')
  await evaluate(page, 'P_05')
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Criterio 2, intento 1: no cumple' }).click()
  await expect(page.getByTestId('save-status')).toHaveText('Sin conexión')
  await logout(page)
  await page.getByRole('button', { name: 'Conservarlas y salir' }).click()
  await context.setOffline(false)
  await login(page, 'rater3')
  await expect(page.getByRole('button', { name: 'Todas (1)' })).toBeVisible()
  await logout(page)
  await login(page, 'rater1')
  await evaluate(page, 'P_05')
  await expect(page.getByRole('button', { name: 'Criterio 2, intento 1: no cumple' })).toHaveAttribute('aria-pressed', 'true')
  await saved(page)
})

test('guardado: usuario deshabilitado y asignación retirada con cambios pendientes', async ({ browser }) => {
  const [page, admin] = [await session(browser, 'rater1'), await session(browser, 'admin1')]
  admin.on('dialog', (d) => void d.accept())
  await evaluate(page, 'P_05')
  const users = async (name: string) => { await admin.goto('/usuarios'); await row(admin, 'E01').getByRole('button', { name, exact: true }).click(); await expect(row(admin, 'E01').getByRole('button', { name: name === 'Habilitar' ? 'Deshabilitar' : 'Habilitar', exact: true })).toBeVisible() }
  await users('Deshabilitar')
  await page.getByRole('button', { name: 'Criterio 3, intento 1: no cumple' }).click()
  await expect(page.getByTestId('save-status')).toHaveText('Error al guardar')
  await expect(page.getByText('Sus cambios se conservan en este equipo')).toBeVisible()
  await users('Habilitar')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await saved(page)

  await admin.goto('/campanas/PILOTO?ver=asignaciones')
  await row(admin, 'P_05.*E01').getByRole('button', { name: 'Retirar' }).click()
  await admin.getByLabel('Motivo').fill('Prueba')
  await admin.getByRole('button', { name: 'Retirar asignación' }).click()
  await expect(row(admin, 'P_05.*E01')).toContainText('Retirada')
  await page.getByRole('button', { name: 'Criterio 4, intento 1: no cumple' }).click()
  await expect(page.getByTestId('save-status')).toHaveText('Error al guardar')
})

test('reproductor: el margen no altera las marcas y un error de lectura se recupera', async ({ browser }) => {
  const page = await session(browser, 'rater3')
  // C todavía tiene su evaluación enviada: se usa la de solo lectura para el margen.
  await openFolder(page, FOLDER)
  await page.getByRole('button', { name: /Enviadas/ }).click()
  await row(page, 'P_01').getByRole('link').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click()
  await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)
  await page.getByLabel('Margen').selectOption('0.25')
  await page.keyboard.press('r')
  await expect.poll(async () => (await videoState(page)).time).toBeGreaterThan(9.7)
  await expect(page.locator('.player-times .right')).toContainText('0:10.00 – 0:15.00')
  await page.getByTestId('video').evaluate((v: HTMLVideoElement) => { v.src = 'blob:invalido' })
  await expect(page.getByText('No se puede reproducir este MP4')).toBeVisible()
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect.poll(async () => (await videoState(page)).ready).toBeGreaterThan(1)
  await expect(page.getByText('No se puede reproducir este MP4')).toHaveCount(0)
})

test('G. Privacidad del recorrido completo', () => {
  const requests = all.flatMap((w) => w.requests)
  expect(new Set(requests.map((r) => new URL(r.url).origin))).toEqual(new Set(['http://127.0.0.1:4174', 'http://127.0.0.1:9199', 'http://127.0.0.1:8180']))
  for (const r of requests.filter((x) => x.bytes > 0)) {
    expect(r.bytes).toBeLessThan(60_000)
    expect(r.body).not.toMatch(/ftyp|moov|mdat|source_id,action|\.mp4|\.csv|\/home\//)
  }
  const unexpected = all.flatMap((w) => w.errors).filter((e) => !/403|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|HTTP error has no status|blob:invalido|ERR_FILE_NOT_FOUND|ERR_UPLOAD_FILE_CHANGED/.test(e))
  expect(unexpected).toEqual([])
})

test('Una lectura sin respuesta no deja la evaluación cargando para siempre', async ({ browser }) => {
  const page = await session(browser, 'rater1')
  await page.getByRole('button', { name: /^Todas \(/ }).click()
  const link = page.getByRole('row').getByRole('link').first()
  await expect(link).toBeVisible()
  await page.clock.install()
  // La conexión se corta: la petición sale y nunca recibe respuesta ni error.
  const reads = '**/documents:batchGet*'
  let lost = 0
  await page.route(reads, () => { lost += 1 })
  await link.click()
  await expect(page.getByText('Cargando…')).toBeVisible()
  await expect.poll(() => lost).toBeGreaterThan(0)
  await page.clock.fastForward(21_000)
  await expect(page.getByRole('alert')).toContainText('El servidor no respondió a tiempo')
  await page.unroute(reads)
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('alert')).toBeHidden()
  await expect(page.locator('.work-top, .participant').first()).toBeVisible()
  await page.context().close()
})
