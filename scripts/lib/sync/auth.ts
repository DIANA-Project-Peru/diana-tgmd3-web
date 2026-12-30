import { chmod, mkdir, readFile, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { Problem, savePrivate } from './source.ts'

async function password() {
  if (process.env.DIANA_ADMIN_PASSWORD) return process.env.DIANA_ADMIN_PASSWORD
  if (!process.stdin.isTTY) throw new Problem('Falta la contraseña de administrador.')
  const rl = createInterface({ input: process.stdin, terminal: true,
    output: new Writable({ write(_chunk, _encoding, done) { done() } }) })
  process.stderr.write('Contraseña de administrador: ')
  try {
    return await rl.question('')
  } finally {
    rl.close()
    process.stderr.write('\n')
  }
}

interface Config {
  project: string
  key: string
  email: string
  environment?: string
  apply: boolean
  logout: boolean
}
export async function connect({ project, key, email, environment, apply, logout }: Config, request: typeof fetch) {
  if (!logout && !apply && (!environment || !project)) return
  if (!/^[a-z0-9][a-z0-9-]*$/.test(project)) throw new Problem('Falta un proyecto válido.')
  const dir = join(homedir(), '.config/diana-tgmd3')
  const path = join(dir, 'session-' + project + '.json')
  if (logout) {
    await rm(path, { force: true })
    return
  }
  const store = process.env.FIRESTORE_EMULATOR_HOST, auth = process.env.FIREBASE_AUTH_EMULATOR_HOST
  const demo = environment === 'emulator'
  const loopback = /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/
  if (!['production', 'staging', 'emulator'].includes(environment ?? '') || project.startsWith('demo-') !== demo ||
      (demo ? !loopback.test(store ?? '') || !loopback.test(auth ?? '') : store !== undefined || auth !== undefined))
    throw new Problem('Configuración de Firebase incompatible con el entorno.')
  let refresh = ''
  try {
    const session = JSON.parse(await readFile(path, 'utf8'))
    if ((!email || email === session.email) && typeof session.refresh === 'string') {
      refresh = session.refresh
      email ||= session.email
    }
  } catch { /* Sign in below */ }
  if (!key || (!refresh && (!email || (!apply && !process.env.DIANA_ADMIN_PASSWORD)))) {
    if (!apply) return
    throw new Problem('Faltan credenciales de Firebase.')
  }
  const base = demo ? 'http://' + auth + '/' : 'https://'
  const query = '?key=' + encodeURIComponent(key)
  let token = '', uid = '', expires = 0
  async function login() {
    let result
    if (refresh) {
      const r = await request(base + 'securetoken.googleapis.com/v1/token' + query, {
        method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }),
      })
      if (r.ok) result = await r.json()
    }
    if (!result && email && (apply || process.env.DIANA_ADMIN_PASSWORD)) {
      const r = await request(base + 'identitytoolkit.googleapis.com/v1/accounts:signInWithPassword' + query, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: await password(), returnSecureToken: true }),
      })
      if (r.ok) result = await r.json()
    }
    token = result?.idToken ?? result?.id_token
    const user = result?.localId ?? result?.user_id
    refresh = result?.refreshToken ?? result?.refresh_token ?? refresh
    if (!token || !user || !refresh || (uid && uid !== user)) throw new Problem('Falló la autenticación de Firebase.')
    uid = user
    expires = Date.now() + 1000 * (Number(result.expiresIn ?? result.expires_in ?? 3600) - 60)
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await chmod(dir, 0o700)
    await savePrivate(path, { email, refresh })
  }
  await login()
  const root = 'projects/' + project + '/databases/(default)/documents'
  const url = (demo ? 'http://' + store : 'https://firestore.googleapis.com') + '/v1/' + root
  async function call(endpoint: string, body?: object) {
    if (Date.now() >= expires) await login()
    const response = await request(url + endpoint, {
      method: body ? 'POST' : 'GET', body: JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    })
    if (!response.ok) throw new Problem('Firestore rechazó la operación (' + response.status + ').')
    return response.json()
  }
  const profile = await call('/users/' + encodeURIComponent(uid))
  if (profile.fields?.role?.stringValue !== 'admin' || profile.fields?.status?.stringValue !== 'active')
    throw new Problem('Se requiere un administrador activo.')
  return { root, uid, call }
}
