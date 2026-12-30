import { expect, test } from '@playwright/test'
import { reset, seed } from '../../scripts/seed-emulator.mjs'
import { login, accessible } from './helpers.ts'

test('Inicio abre un único estudio, conserva los enlaces anteriores y respeta los tres perfiles', async ({ browser }) => {
  await reset()
  await seed()
  const admin = await (await browser.newContext()).newPage()
  await login(admin, 'admin1', '/')
  await expect(admin.getByRole('heading', { name: 'Avance por evaluador' })).toBeVisible()
  await accessible(admin, 'Inicio de administración')
  await admin.reload()
  await admin.getByRole('link', { name: 'Registrar participantes' }).click()
  await expect(admin.getByRole('button', { name: 'Participantes', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await admin.goto('/campanas/DIANA?ver=asignaciones')
  await expect(admin.getByRole('button', { name: 'Asignaciones', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await admin.getByRole('link', { name: 'Estudios', exact: true }).click()
  await expect(admin.locator('tbody tr')).toHaveCount(1)
  await admin.getByRole('link', { name: 'Usuarios' }).click()
  await expect(admin.getByLabel('Filtrar por rol').locator('option')).toHaveText(['Todos los roles', 'Administrador', 'Evaluador', 'Revisor'])
  await admin.context().close()

  for (const [user, label] of [['adj1', 'Por resolver'], ['rater1', 'Con archivos locales']]) {
    const page = await (await browser.newContext()).newPage()
    await login(page, user, '/')
    await expect(page.locator('.facts')).toContainText(label)
    await expect(page.getByRole('link', { name: 'Usuarios' })).toHaveCount(0)
    await accessible(page, user)
    await page.goto('/usuarios')
    await expect(page.locator('.facts')).toContainText(label)
    await page.context().close()
  }
})
