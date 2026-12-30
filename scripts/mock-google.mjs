import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const scope = 'openid email https://www.googleapis.com/auth/drive.readonly'
const seconds = () => Math.floor(Date.now() / 1000)
// Las huellas de un archivo grande no cambian entre peticiones: se calculan una vez.
const hashed = new Map()
async function metadata(file) {
  const { size, mtimeMs } = await stat(file.path)
  const key = `${file.id}|${file.path}|${size}|${mtimeMs}`
  if (!hashed.has(key)) hashed.set(key, computed(file))
  return hashed.get(key)
}
async function computed({ id, path, name, parents = [], trashed = false }) {
  const sha = createHash('sha256'),
    md5 = createHash('md5')
  for await (const chunk of createReadStream(path)) {
    sha.update(chunk)
    md5.update(chunk)
  }
  return {
    id,
    name,
    parents,
    trashed,
    size: String((await stat(path)).size),
    sha256Checksum: sha.digest('hex'),
    md5Checksum: md5.digest('hex'),
  }
}

async function stream(req, res, file, cut) {
  const { size } = await stat(file.path)
  const range = req.headers.range
  const parts = /^bytes=(\d+)-(\d*)$/.exec(range ?? '')
  const start = Number(parts?.[1] ?? 0)
  const end = Math.min(size - 1, parts?.[2] ? Number(parts[2]) : size - 1)
  res.setHeader('Accept-Ranges', 'bytes')
  if (range !== undefined && (!parts || start > end)) {
    res.writeHead(416, { 'Content-Range': 'bytes */' + size })
    return res.end()
  }
  if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
  const length = end - start + 1
  res.writeHead(range ? 206 : 200, { 'Content-Length': length, 'Content-Type': 'application/octet-stream' })
  if (!length) return res.end()
  const truncate = Number.isInteger(cut) && cut >= 0 && cut < length
  if (truncate && !cut) return res.destroy()
  const source = createReadStream(file.path, { start, end: truncate ? start + cut - 1 : end })
  res.on('close', () => source.destroy())
  source.on('error', () => res.destroy())
  if (truncate) source.on('end', () => res.socket?.end())
  source.pipe(res, { end: !truncate })
}

export function mockRoutes({ clientId, files = [] }) {
  const tokens = new Map(),
    byId = new Map(files.map((f) => [f.id, f]))
  const permissions = Object.fromEntries(files.map((f) => [f.id, []]))
  const counters = { list: 0, create: 0, get: 0, delete: 0, metadata: 0, media: 0 }
  const state = { permissions, counters }
  const faults = []
  async function route(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Range, Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS')
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length')
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    const method = req.method
    if (method === 'OPTIONS') return send(204)
    const { pathname, searchParams } = new URL(req.url, 'http://localhost')
    let raw = ''
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 65536) return send(400)
    }
    const issue = (sa, claims) => {
      const access_token = (sa ? 'mock-sa-' : 'mock-user-') + randomUUID()
      tokens.set(access_token, { sa, claims, exp: seconds() + 3600 })
      return send(200, { access_token, expires_in: 3600, token_type: 'Bearer', ...(!sa && { scope }) })
    }
    if (method === 'POST' && pathname === '/token') {
      const form = new URLSearchParams(raw)
      if (form.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:jwt-bearer') return send(400)
      const jwt = form.get('assertion')
      if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(jwt)) return send(400)
      const [header, payload] = jwt
        .split('.')
        .slice(0, 2)
        .map((v) => JSON.parse(Buffer.from(v, 'base64url').toString()))
      if (header.alg !== 'RS256' || !payload.iss || !payload.scope || !payload.aud || !(payload.exp > seconds()))
        return send(400)
      return issue(true, {})
    }
    if (method === 'GET' && pathname === '/mock/state') return send(200, state)
    if (method === 'POST' && pathname.startsWith('/mock/')) {
      const body = JSON.parse(raw)
      const { email, sub, client_id: aud = clientId, file_id, token } = body
      if (pathname === '/mock/issue' && email)
        return issue(false, { aud, azp: aud, sub: sub ?? email.toLowerCase(), email, email_verified: 'true', scope })
      if (pathname === '/mock/expire') tokens.delete(token)
      else if (pathname === '/mock/revoke' && byId.has(file_id)) {
        permissions[file_id] = permissions[file_id].filter((p) => p.emailAddress.toLowerCase() !== email.toLowerCase())
      } else if (pathname === '/mock/faults') faults.push({ times: 1, ...body })
      // Solo pruebas: registra archivos de una carpeta sintética después de arrancar.
      else if (pathname === '/mock/files' && Array.isArray(body.files)) {
        for (const f of body.files) {
          if (typeof f?.id !== 'string' || typeof f.path !== 'string' || typeof f.name !== 'string') return send(400)
          byId.set(f.id, f)
          permissions[f.id] ??= []
        }
      }
      else return send(400)
      return send(200, { ok: true })
    }
    if (method === 'GET' && pathname === '/tokeninfo') {
      const user = tokens.get(searchParams.get('access_token'))
      if (!user || user.sa || user.exp <= seconds()) return send(400)
      return send(200, { ...user.claims, exp: user.exp, expires_in: user.exp - seconds() })
    }
    const match = /^\/drive\/v3\/files\/([^/]+)(?:\/(permissions)(?:\/([^/]+))?)?$/.exec(pathname)
    if (!match) return send(404)
    const [, id, manage, pid] = match
    const auth = tokens.get(/^Bearer (\S+)$/i.exec(req.headers.authorization)?.[1])
    if (!auth || auth.exp <= seconds()) return send(401)
    const file = byId.get(id)
    if (!file) return send(404)
    const list = permissions[id]
    const find = (email) => list.find((p) => p.emailAddress.toLowerCase() === email.toLowerCase())
    if (!auth.sa && (manage || !find(auth.claims.email))) return send(403)
    const media = !manage && searchParams.get('alt') === 'media'
    const fault = faults.find((f) => f.times > 0 && (!f.file_id || f.file_id === id) && (f.status || media))
    if (fault) {
      fault.times--
      if (fault.status) return send(fault.status, { error: { code: fault.status } })
    }
    if (!manage && method === 'GET') {
      if (media) {
        counters.media++
        return stream(req, res, file, fault?.cut_after_bytes)
      }
      counters.metadata++
      return send(200, await metadata(file))
    }
    if (pid) {
      const index = list.findIndex((p) => p.id === pid)
      if (index < 0) return send(404)
      if (method === 'GET') {
        counters.get++
        return send(200, list[index])
      }
      if (method === 'DELETE') {
        counters.delete++
        list.splice(index, 1)
        return send(204)
      }
    } else if (manage && method === 'GET') {
      counters.list++
      return send(200, { permissions: list })
    } else if (manage && method === 'POST') {
      const { emailAddress, type, role } = JSON.parse(raw)
      if (!emailAddress || !type || !role) return send(400)
      const existing = find(emailAddress)
      if (existing) return send(200, existing)
      counters.create++
      const permission = { id: randomUUID(), emailAddress, type, role }
      list.push(permission)
      return send(200, permission)
    }
    send(404)
  }
  return { route, state }
}

export async function startMockGoogle({ port = 0, clientId, files = [] }) {
  const { route, state } = mockRoutes({ clientId, files })
  const server = createServer((req, res) =>
    route(req, res).catch(() => {
      if (res.headersSent) return res.destroy()
      res.writeHead(400)
      res.end()
    }),
  )
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const close = () =>
    new Promise((resolve) => {
      server.close(resolve)
      server.closeAllConnections()
    })
  return { url: 'http://127.0.0.1:' + server.address().port, close, state }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({
      options: { port: { type: 'string' }, 'client-id': { type: 'string' }, files: { type: 'string' } },
    })
    const { url } = await startMockGoogle({
      port: Number(values.port ?? 0),
      clientId: values['client-id'],
      files: JSON.parse(values.files ?? '[]'),
    })
    console.log(url)
  } catch {
    console.error('mock_start_failed')
    process.exitCode = 1
  }
}
