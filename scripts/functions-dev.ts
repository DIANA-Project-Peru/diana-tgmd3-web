import type { IncomingMessage, ServerResponse } from 'node:http'
import { failure, Failure, limit } from '../netlify/lib/api.ts'
import { createDriveLinkHandler, createDriveStatusHandler } from '../netlify/lib/links.ts'
import { createAccessPlanHandler } from '../netlify/lib/plan.ts'
import { createAccessRunHandler } from '../netlify/lib/run.ts'
import { createDownloadAccessHandler } from '../netlify/lib/download.ts'

export function apiMiddleware(env: Record<string, string>) {
  const deps = { env, fetch, now: Date.now }
  const routes: Record<string, (req: Request) => Promise<Response>> = {
    '/api/drive-status': createDriveStatusHandler(deps),
    '/api/drive-link': createDriveLinkHandler(deps),
    '/api/access-plan': createAccessPlanHandler(deps),
    '/api/access-run': createAccessRunHandler(deps),
    '/api/download-access': createDownloadAccessHandler(deps),
  }
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url?.split('?')[0] ?? ''
    if (!Object.hasOwn(routes, path)) return next()
    let response: Response
    try {
      const chunks: Buffer[] = []
      let total = 0
      if (Number(req.headers['content-length']) > limit) throw new Failure()
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        total += chunk.length
        if (total > limit) throw new Failure()
        chunks.push(chunk)
      }
      const headers = new Headers()
      for (let i = 0; i < req.rawHeaders.length; i += 2) headers.append(req.rawHeaders[i], req.rawHeaders[i + 1])
      if (!['POST', 'GET'].includes(req.method!)) throw new Failure()
      response = await routes[path](
        new Request('http://localhost' + path, {
          method: req.method,
          headers,
          body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        }),
      )
    } catch (e) {
      req.resume()
      response = failure(e)
    }
    res.statusCode = response.status
    response.headers.forEach((value, name) => res.setHeader(name, value))
    res.end(Buffer.from(await response.arrayBuffer()))
  }
}
