import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { expect, test, vi } from 'vitest'
import { apiMiddleware } from '../../scripts/functions-dev.ts'

test('dev adapter forwards unknown routes, limits chunked input and serves JSON', async () => {
  const api = apiMiddleware({})
  const next = vi.fn()
  const send = async (path: string, method: string, size: number) => {
    const req = new IncomingMessage(new Socket())
    req.method = method
    req.url = path
    req.push(Buffer.alloc(size))
    req.push(null)
    const res = new ServerResponse(req)
    const end = vi.spyOn(res, 'end')
    await api(req, res, next)
    const data = end.mock.calls[0]?.[0]
    req.socket.destroy()
    return { status: res.statusCode, body: data && JSON.parse(String(data)), cache: res.getHeader('cache-control') }
  }
  await send('/elsewhere', 'GET', 0)
  expect(next).toHaveBeenCalledOnce()
  expect(await send('/api/drive-link', 'POST', 65537)).toMatchObject({
    status: 400,
    body: { ok: false, error: { code: 'invalid' } },
  })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    expect(await send('/api/drive-status?test', 'GET', 0)).toMatchObject({
      status: 200,
      cache: 'no-store',
      body: { ok: true, configured: false },
    })
  } finally {
    log.mockRestore()
  }
})
