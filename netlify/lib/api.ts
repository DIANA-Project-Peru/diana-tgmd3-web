import { sign } from 'node:crypto'
import type { ApiError, ApiErrorCode } from '../../src/domain/distribution/types.ts'
import type { Role, UserProfile } from '../../src/domain/model.ts'
import { Conflict, firestore } from './firestore.ts'

export interface Deps {
  env: Record<string, string | undefined>
  fetch: typeof fetch
  now: () => number
}
const overrides = ['GOOGLE_API_BASE', 'GOOGLE_TOKEN_URL', 'GOOGLE_TOKENINFO_URL']
function local(url?: string) {
  try {
    const u = new URL(url ?? '')
    return (
      ['http:', 'https:'].includes(u.protocol) &&
      ['127.0.0.1', 'localhost'].includes(u.hostname) &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
    )
  } catch {
    return false
  }
}
export function configProblem(e: Deps['env']) {
  const mode = e.DIANA_FUNCTIONS_ENV
  if (!mode || !['production', 'staging', 'emulator'].includes(mode)) return 'invalid_environment'
  if (
    !e.FIREBASE_PROJECT_ID ||
    !/^[\w-]+$/.test(e.FIREBASE_PROJECT_ID) ||
    ['FIREBASE_WEB_API_KEY', 'GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_SA_EMAIL', 'GOOGLE_SA_PRIVATE_KEY'].some(
      (k) => !e[k]?.trim(),
    )
  )
    return 'missing_configuration'
  const demo = e.FIREBASE_PROJECT_ID.startsWith('demo-')
  if (mode === 'emulator') {
    if (!demo) return 'unsafe_project'
    if (
      ![e.FIRESTORE_EMULATOR_HOST, e.FIREBASE_AUTH_EMULATOR_HOST].every(
        (h) => h && /^(localhost|127\.0\.0\.1):\d+$/.test(h),
      )
    )
      return 'unsafe_emulator_host'
    if (!overrides.every((k) => local(e[k]))) return 'unsafe_google_url'
  } else if (
    demo ||
    [...overrides, 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST'].some((k) => e[k] !== undefined)
  )
    return 'unsafe_cloud_configuration'
}

const messages = {
  invalid: 'Revise los datos enviados.',
  unauthenticated: 'Inicie sesión de nuevo.',
  forbidden: 'No tiene acceso.',
  conflict: 'El acceso cambió o está en uso. Inténtelo de nuevo.',
  not_configured: 'El servicio no está configurado.',
  drive_unavailable: 'No se pudo acceder a Drive.',
  not_linked: 'Vincule su cuenta de Google.',
  internal: 'No se pudo completar la solicitud. Inténtelo de nuevo.',
}
export class Failure extends Error {
  status: number
  code: ApiErrorCode
  constructor(status = 400, code: ApiErrorCode = 'invalid', message = messages[code]) {
    super(message)
    this.status = status
    this.code = code
  }
}
export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}
export function failure(error: unknown) {
  const f =
    error instanceof Failure
      ? error
      : error instanceof Conflict
        ? new Failure(409, 'conflict')
        : new Failure(503, 'internal')
  if (f.status === 503) console.error(f.code)
  return json({ ok: false, error: { code: f.code, message: f.message } } satisfies ApiError, f.status)
}
export const validId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,256}$/.test(v)
export const limit = 65536
async function parse(req: Request) {
  if (Number(req.headers.get('content-length')) > limit) throw new Failure()
  const reader = req.body?.getReader()
  if (!reader) throw new Failure()
  const chunks = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > limit) {
      void reader.cancel()
      throw new Failure()
    }
    chunks.push(value)
  }
  try {
    const obj = JSON.parse(Buffer.concat(chunks).toString())
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj
  } catch {
    /* invalid body */
  }
  throw new Failure()
}

function serviceAccount({ env: e, now, fetch }: Deps) {
  let cached = '',
    expires = 0
  let pending: Promise<string> | undefined
  async function exchange() {
    const aud = e.GOOGLE_TOKEN_URL ?? 'https://oauth2.googleapis.com/token'
    const iat = Math.floor(now() / 1000)
    const scope = 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/drive'
    const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url')
    const input =
      part({ alg: 'RS256', typ: 'JWT' }) + '.' + part({ iss: e.GOOGLE_SA_EMAIL, scope, aud, iat, exp: iat + 3600 })
    const signature = sign('RSA-SHA256', Buffer.from(input), e.GOOGLE_SA_PRIVATE_KEY!.replace(/\\n/g, '\n'))
    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: input + '.' + signature.toString('base64url'),
    })
    const r = await fetch(aud, { method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(5000) })
    if (!r.ok) throw Error()
    const result = await r.json()
    if (!result.access_token) throw Error()
    expires = (iat + Number(result.expires_in) - 60) * 1000
    return (cached = String(result.access_token))
  }
  return () =>
    now() < expires
      ? Promise.resolve(cached)
      : (pending ??= exchange().finally(() => {
          pending = undefined
        }))
}

export interface Context extends Deps {
  db: ReturnType<typeof firestore>
  token: () => Promise<string>
  user: UserProfile
  deadline: number
}
export function endpoint<B, R>(
  deps: Deps,
  roles: readonly Role[],
  handle: (ctx: Context, body: B) => Promise<R>,
  status = false,
) {
  const token = serviceAccount(deps)
  const { env: e, now } = deps
  return async (req: Request) => {
    try {
      const problem = configProblem(e)
      if (problem) {
        console.error(problem)
        if (status) return json({ ok: true, configured: false, link: null })
        throw new Failure(503, 'not_configured')
      }
      if (req.method !== (status ? 'GET' : 'POST')) throw new Failure()
      const deadline = now() + 40000
      const fetch: typeof globalThis.fetch = (url, opts) => {
        const ms = Math.min(6000, deadline + 9000 - now())
        if (ms <= 0) throw Error()
        return deps.fetch(url, { signal: AbortSignal.timeout(ms), ...opts, redirect: 'error' })
      }
      const idToken = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1]
      if (!idToken) throw new Failure(401, 'unauthenticated')
      const body = status ? {} : await parse(req)
      const auth = e.FIREBASE_AUTH_EMULATOR_HOST ? 'http://' + e.FIREBASE_AUTH_EMULATOR_HOST + '/' : 'https://'
      const r = await fetch(
        auth + 'identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(e.FIREBASE_WEB_API_KEY!),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        },
      )
      if (r.status >= 500 || r.status === 429) throw Error()
      const account = r.ok && (await r.json()).users?.[0]
      const uid = account?.localId
      if (!validId(uid) || account.disabled) throw new Failure(401, 'unauthenticated')
      const db = firestore(e.FIREBASE_PROJECT_ID!, e.FIRESTORE_EMULATOR_HOST, fetch, token)
      const user = (await db.get<UserProfile>('users/' + uid))?.data
      if (!user || user.uid !== uid || user.status !== 'active' || !roles.includes(user.role))
        throw new Failure(403, 'forbidden')
      return json(await handle({ ...deps, fetch, db, user, token, deadline }, body))
    } catch (err) {
      return failure(err)
    }
  }
}
