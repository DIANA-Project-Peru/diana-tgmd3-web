// Sirve una compilación con las cabeceras y la redirección SPA de netlify.toml,
// para probar la misma CSP que en producción. Solo escucha en 127.0.0.1.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'

const [dir = 'dist', port = '4173'] = process.argv.slice(2)
const toml = readFileSync('netlify.toml', 'utf8')
const block = /for = "\/\*"\s+\[headers\.values\]([\s\S]*?)\n\[\[/.exec(toml)[1]
const headers = Object.fromEntries([...block.matchAll(/^\s*([\w-]+) = "(.*)"$/gm)].map((m) => [m[1], m[2]]))
delete headers['Strict-Transport-Security']
if (dir.includes('emulator')) headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:9199 http://127.0.0.1:8180")
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.png': 'image/png', '.woff2': 'font/woff2' }

// Con la compilación de emuladores: funciones y simulador de Google (requiere `node --import tsx`).
const stack = dir.includes('emulator') ? await (await import('./local-stack.ts')).startLocalStack() : null
/** true si el intermediario respondió; false si pasó la petición al siguiente. */
const handled = (middleware, request, response) => new Promise((resolve) => {
  response.once('close', () => resolve(true))
  void middleware(request, response, () => resolve(false))
})

createServer(async (request, response) => {
  if (stack && (await handled(stack.mock, request, response) || await handled(stack.api, request, response))) return
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname))
  const asked = join(dir, path)
  const file = existsSync(asked) && statSync(asked).isFile() ? asked : join(dir, 'index.html')
  response.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
  response.end(await readFile(file))
}).listen(Number(port), '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`))
