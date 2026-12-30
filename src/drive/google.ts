// Acceso de lectura a Google Drive con la cuenta de Google de quien trabaja.
// El token se pide con Google Identity Services, vive solo en memoria y solo
// se envía a googleapis.com (y una vez a la función drive-link, que lo valida
// y lo descarta). Nunca se guarda ni se registra.
import { firebaseEnv } from '../firebase/app.ts'

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly'
const SCOPES = `openid email ${DRIVE_SCOPE}`

interface DriveConfig { enabled: boolean; clientId: string; apiBase: string; mock: boolean }

/** En los emuladores, el simulador de Google se sirve en el mismo origen (/mock-google). */
export function driveConfig(env: Record<string, unknown> = import.meta.env): DriveConfig {
  const get = (k: string) => String(env[k] ?? '').trim()
  const mock = firebaseEnv.useEmulators && get('VITE_GOOGLE_MOCK') !== 'false'
  if (mock) return { enabled: true, clientId: get('VITE_GOOGLE_CLIENT_ID') || 'diana-test-client', apiBase: '/mock-google', mock: true }
  const clientId = get('VITE_GOOGLE_CLIENT_ID')
  return { enabled: get('VITE_DRIVE_ENABLED') === 'true' && clientId !== '', clientId, apiBase: 'https://www.googleapis.com', mock: false }
}

interface Token { value: string; expires: number; email: string }
let current: Token | null = null
const listeners = new Set<() => void>()
const notify = () => { for (const l of listeners) l() }
export const onTokenChange = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const hasToken = () => current !== null && current.expires > Date.now() + 60_000

/** Olvida el token (cambio de usuario o cierre de sesión). */
export function forgetToken() {
  const old = current
  current = null
  notify()
  const google = (window as unknown as { google?: GoogleApi }).google
  if (old && google && !driveConfig().mock) google.accounts.oauth2.revoke(old.value, () => {})
}

interface TokenResponse { access_token?: string; expires_in?: number | string; error?: string }
interface GoogleApi {
  accounts: { oauth2: {
    initTokenClient(c: { client_id: string; scope: string; hint?: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string }) => void }): { requestAccessToken(o?: { prompt?: string; hint?: string }): void }
    revoke(token: string, done: () => void): void
  } }
}

let script: Promise<GoogleApi> | null = null
function loadGis(): Promise<GoogleApi> {
  script ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script')
    tag.src = 'https://accounts.google.com/gsi/client'
    tag.async = true
    tag.onload = () => { const g = (window as unknown as { google?: GoogleApi }).google; if (g) resolve(g); else reject(new Error('Google no respondió.')) }
    tag.onerror = () => { script = null; reject(new Error('No se pudo cargar el inicio de sesión de Google. Compruebe su conexión o si un bloqueador lo impide.')) }
    document.head.append(tag)
  })
  return script
}

export class GoogleAuthError extends Error {}

/**
 * Devuelve un token válido. `interactive` abre la ventana de Google si hace
 * falta (debe llamarse desde un clic). `hint` sugiere la cuenta vinculada.
 */
export async function getDriveToken(options: { interactive: boolean; hint?: string; email?: string; forcePrompt?: boolean }): Promise<string> {
  if (hasToken() && !options.forcePrompt) return current!.value
  const config = driveConfig()
  if (!config.enabled) throw new GoogleAuthError('La descarga desde Google Drive no está habilitada en este entorno.')
  if (config.mock) {
    // Emuladores: la cuenta de Google de prueba es el correo de la sesión.
    const email = options.hint || options.email || 'sin-cuenta@demo.test'
    const response = await fetch(`${config.apiBase}/mock/issue`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, client_id: config.clientId }) })
    if (!response.ok) throw new GoogleAuthError('El simulador de Google no respondió.')
    const data = await response.json() as TokenResponse
    current = { value: data.access_token!, expires: Date.now() + Number(data.expires_in ?? 3600) * 1000, email }
    notify()
    return current.value
  }
  if (!options.interactive) throw new GoogleAuthError('Hace falta autorizar de nuevo el acceso a Google Drive.')
  const google = await loadGis()
  const response = await new Promise<TokenResponse>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: config.clientId, scope: SCOPES, hint: options.hint,
      callback: resolve,
      error_callback: (e) => reject(new GoogleAuthError(e.type === 'popup_closed' ? 'Se cerró la ventana de Google antes de autorizar.' : e.type === 'popup_failed_to_open' ? 'El navegador bloqueó la ventana de Google. Permita ventanas emergentes para este sitio.' : 'Google no concedió el acceso.')),
    })
    client.requestAccessToken({ prompt: options.forcePrompt ? 'consent' : '', hint: options.hint })
  })
  if (!response.access_token) throw new GoogleAuthError(response.error === 'access_denied' ? 'No se concedió el acceso a Google Drive.' : 'Google no concedió el acceso.')
  current = { value: response.access_token, expires: Date.now() + Number(response.expires_in ?? 3600) * 1000, email: options.hint ?? '' }
  notify()
  return current.value
}

/** Tras un 401 de Drive: el token caducó o se revocó. */
export function expireToken() { current = null; notify() }
