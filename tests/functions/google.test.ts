import { Readable, Writable } from 'node:stream'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
// @ts-expect-error Plain JS CLI has no declarations.
import { mockRoutes, startMockGoogle } from '../../scripts/mock-google.mjs'

const path = fileURLToPath(import.meta.url)
const options = { port: 0, clientId: 'client', files: [{ id: 'v', path, name: 'sample' }] }
type Requester = (path: string, init?: RequestInit) => Promise<Response>
async function exercise(request: Requester) {
  const post = async (path: string, data: object) => request(path, { method: 'POST', body: JSON.stringify(data) })
  const { access_token: user } = await (await post('/mock/issue', { email: 'person@example.org' })).json()
  const info = '/tokeninfo?access_token=' + user
  expect(await (await request(info)).json()).toMatchObject({ aud: 'client' })
  const encode = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const assertion = [
    encode({ alg: 'RS256' }),
    encode({ iss: 'test', scope: 'drive', aud: 'test', exp: Date.now() / 1000 + 60 }),
    'signature',
  ].join('.')
  const { access_token: sa } = await (
    await request('/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    })
  ).json()
  const file = '/drive/v3/files/v'
  const media = file + '?alt=media'
  const headers = { authorization: 'Bearer ' + user }
  const preflight = await request(media, { method: 'OPTIONS' })
  expect(preflight.status).toBe(204)
  expect(preflight.headers.get('access-control-allow-origin')).toBe('*')
  expect(preflight.headers.get('access-control-allow-headers')).toContain('Range')
  expect((await request(media)).status).toBe(401)
  expect((await request(media, { headers })).status).toBe(403)
  expect((await request(file, { headers })).status).toBe(403)
  const create = (token: string) =>
    request(file + '/permissions', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token },
      body: JSON.stringify({ emailAddress: 'person@example.org', role: 'reader', type: 'user' }),
    })
  expect((await create(user)).status).toBe(403)
  expect(await (await create(sa)).json()).toEqual(await (await create(sa)).json())
  const bytes = await readFile(path)
  expect(await (await request(file, { headers })).json()).toMatchObject({ size: String(bytes.length) })
  const range = (range: string) => request(media, { headers: { ...headers, range } })
  const part = await range('bytes=2-5')
  expect(part.status).toBe(206)
  expect(part.headers.get('content-range')).toBe('bytes 2-5/' + bytes.length)
  expect(Buffer.from(await part.arrayBuffer())).toEqual(bytes.subarray(2, 6))
  expect((await range('bytes=' + bytes.length + '-')).status).toBe(416)
  expect((await range('bytes=5-2')).status).toBe(416)
  await post('/mock/faults', { file_id: 'v', status: 429, times: 1 })
  expect((await range('bytes=0-')).status).toBe(429)
  expect((await range('bytes=0-')).status).toBe(206)
  await post('/mock/faults', { file_id: 'v', cut_after_bytes: 4 })
  await expect(request(media, { headers }).then((r) => r.arrayBuffer())).rejects.toThrow()
  await post('/mock/revoke', { file_id: 'v', email: 'person@example.org' })
  expect((await request(media, { headers })).status).toBe(403)
  await post('/mock/expire', { token: user })
  expect((await request(info)).status).toBe(400)
}
test('mock Google over loopback', async (t) => {
  const server = await startMockGoogle(options).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'EPERM' || e.code === 'EACCES') return t.skip()
    throw e
  })
  try {
    await exercise((path, init) => fetch(server.url + path, init))
  } finally {
    await server.close()
  }
})
test('mock Google streams, ranges, CORS, credentials and faults in memory', async () => {
  const { route } = mockRoutes(options)
  await exercise(async (url, init) => {
    const chunks: Buffer[] = []
    const headers = new Headers()
    let status = 200
    const req = Object.assign(Readable.from(init?.body ? [init.body] : []), {
      url,
      method: init?.method ?? 'GET',
      headers: init?.headers ?? {},
    })
    const res = Object.assign(
      new Writable({
        write(chunk, _, done) {
          chunks.push(chunk)
          done()
        },
      }),
      {
        socket: { end: () => res.destroy(Error('truncated')) },
        setHeader: (k: string, v: string) => headers.set(k, v),
        writeHead(code: number, h: Record<string, string> = {}) {
          status = code
          for (const [k, v] of Object.entries(h)) headers.set(k, v)
        },
      },
    )
    const finished = once(res, 'finish')
    await route(req, res)
    await finished
    return new Response(status === 204 ? null : Buffer.concat(chunks), { status, headers })
  })
})
