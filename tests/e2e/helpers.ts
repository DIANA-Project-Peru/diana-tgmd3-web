import { expect, type Page } from '@playwright/test'

export async function login(page: Page, user: string) {
  await page.goto('/')
  await page.getByLabel('Correo electrónico').fill(`${user}@demo.test`)
  await page.getByLabel('Contraseña').fill('demo-1234')
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible()
}
export const openFolder = (page: Page, folder: string) => page.getByTestId('folder-input').setInputFiles(folder)
export const saved = (page: Page) => expect(page.getByTestId('save-status')).toHaveText('Guardado')
export const videoTime = (page: Page) => page.getByTestId('video').evaluate((v: HTMLVideoElement) => v.currentTime)
export const videoState = (page: Page) => page.getByTestId('video').evaluate((v: HTMLVideoElement) => ({ paused: v.paused, rate: v.playbackRate, time: v.currentTime, ready: v.readyState }))

/** Errores de consola y tráfico saliente de la página. */
export function watch(page: Page) {
  const errors: string[] = []
  const requests: { url: string; bytes: number; body: string }[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url().startsWith('blob:')) return
    const body = r.postDataBuffer()
    requests.push({ url: r.url(), bytes: body?.length ?? 0, body: body?.toString('latin1') ?? '' })
  })
  return { errors, requests }
}

/** Marca todos los participantes nuevos de la carpeta y los registra. */
export async function registerAll(page: Page, count: number) {
  await page.getByRole('button', { name: 'Marcar los visibles' }).click()
  await page.getByRole('button', { name: `Registrar ${count}`, exact: true }).click()
}
