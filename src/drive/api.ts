// Llamadas a las funciones de Netlify. Solo viaja el token de sesión de
// Firebase de quien llama; las credenciales de Drive del servidor nunca llegan
// al navegador.
import { auth } from '../firebase/app.ts'
import type { ApiError, ApiErrorCode } from '../domain/distribution/types.ts'
import { withTimeout } from '../state/timeout.ts'

export class ApiFailure extends Error {
  readonly code: ApiErrorCode
  constructor(code: ApiErrorCode, message: string) { super(message); this.code = code }
}

const FALLBACK: Partial<Record<ApiErrorCode, string>> = {
  not_configured: 'La distribución por Google Drive todavía no está configurada en este entorno. Puede seguir trabajando con archivos locales.',
  drive_unavailable: 'Google Drive no responde en este momento. Vuelva a intentarlo en unos minutos.',
  unauthenticated: 'La sesión caducó. Vuelva a ingresar.',
}

export async function callApi<T>(name: string, body?: unknown, timeoutMs = 65_000): Promise<T> {
  const user = auth.currentUser
  if (!user) throw new ApiFailure('unauthenticated', FALLBACK.unauthenticated!)
  const token = await user.getIdToken()
  let response: Response
  try {
    response = await withTimeout(fetch(`/api/${name}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit', cache: 'no-store',
    }), timeoutMs)
  } catch {
    throw new ApiFailure('drive_unavailable', 'No se pudo contactar con el servidor de DIANA. Compruebe su conexión.')
  }
  const data = await response.json().catch(() => null) as (T & { ok?: boolean }) | ApiError | null
  if (!data) throw new ApiFailure(response.status === 404 ? 'not_configured' : 'internal', response.status === 404 ? FALLBACK.not_configured! : 'El servidor devolvió una respuesta no válida.')
  if (data.ok === false) {
    const { code, message } = (data as ApiError).error
    throw new ApiFailure(code, message || FALLBACK[code] || 'No se pudo completar la operación.')
  }
  return data as T
}
