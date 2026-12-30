import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/setup.ts',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  // Sin capturas, trazas ni video: podrían contener imágenes de participantes.
  use: { actionTimeout: 10_000, baseURL: 'http://127.0.0.1:4174', viewport: { width: 1366, height: 768 }, screenshot: 'off', trace: 'off', video: 'off', channel: 'chromium', launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } },
  webServer: { command: 'node --import tsx scripts/serve-dist.mjs dist-emulator 4174', url: 'http://127.0.0.1:4174', reuseExistingServer: false },
})
