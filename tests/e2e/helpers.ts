import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

export async function login(page: Page, user: string, start?: string) {
  await page.goto(start ?? (user === 'admin1' || user === 'adj1' ? '/estudios' : '/'))
  await page.getByLabel('Correo electrónico').fill(`${user}@demo.test`)
  await page.getByLabel('Contraseña').fill('demo-1234')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page.getByTestId('user-menu')).toBeVisible()
}
export async function logout(page: Page) {
  await page.getByTestId('user-menu').click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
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

/** Sin infracciones graves de WCAG 2.1 A y AA. */
export async function accessible(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), where).toEqual([])
}
