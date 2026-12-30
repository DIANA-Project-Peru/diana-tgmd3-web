// Entorno local de las funciones: simulador de Google (Drive, OAuth, cuenta de
// servicio) y las mismas funciones que en Netlify, servidas en /api del mismo
// origen. Solo para los emuladores: el proyecto es «demo-*», todas las
// direcciones son 127.0.0.1 y la clave de la cuenta de servicio es efímera
// (se genera al arrancar y no se guarda en ningún sitio).
import { generateKeyPairSync } from 'node:crypto'
import { request as forward, type IncomingMessage, type ServerResponse } from 'node:http'
// @ts-expect-error: módulo JavaScript sin tipos (también lo importan las pruebas así).
import { startMockGoogle } from './mock-google.mjs'
import { apiMiddleware } from './functions-dev.ts'

export const MOCK_PORT = Number(process.env.DIANA_MOCK_GOOGLE_PORT ?? 4320)
export const TEST_CLIENT_ID = 'diana-test-client'

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void

let running: Promise<{ api: Middleware; mock: Middleware; url: string; close(): Promise<void> }> | null = null

export function startLocalStack(options: { firestore?: string; auth?: string } = {}) {
  running ??= (async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
    const google = await startMockGoogle({ port: MOCK_PORT, clientId: TEST_CLIENT_ID, files: [] }) as { url: string; close(): Promise<void> }
    const url = google.url.replace(/\/$/, '')
    const env: Record<string, string> = {
      DIANA_FUNCTIONS_ENV: 'emulator', FIREBASE_PROJECT_ID: 'demo-diana-tgmd3', FIREBASE_WEB_API_KEY: 'demo-key',
      GOOGLE_OAUTH_CLIENT_ID: TEST_CLIENT_ID, GOOGLE_SA_EMAIL: 'diana-local@demo-diana-tgmd3.iam.gserviceaccount.com', GOOGLE_SA_PRIVATE_KEY: privateKey,
      FIRESTORE_EMULATOR_HOST: options.firestore ?? '127.0.0.1:8180', FIREBASE_AUTH_EMULATOR_HOST: options.auth ?? '127.0.0.1:9199',
      GOOGLE_API_BASE: url, GOOGLE_TOKEN_URL: `${url}/token`, GOOGLE_TOKENINFO_URL: `${url}/tokeninfo`,
    }
    // El navegador llega al simulador por /mock-google del mismo origen (también por un túnel SSH).
    const mock: Middleware = (req, res, next) => {
      if (!req.url?.startsWith('/mock-google/')) return next()
      const target = new URL(req.url.slice('/mock-google'.length), url)
      const out = forward(target, { method: req.method, headers: { ...req.headers, host: target.host } }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers)
        // Un corte del origen debe llegar como corte al navegador, no como espera infinita.
        answer.on('aborted', () => res.destroy())
        answer.on('error', () => res.destroy())
        answer.pipe(res)
      })
      out.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
      req.pipe(out)
    }
    return { api: apiMiddleware(env) as Middleware, mock, url, close: () => google.close() }
  })()
  return running
}
