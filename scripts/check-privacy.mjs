// Revisa lo que Git versionaría y las compilaciones: sin material de
// participantes, rutas locales ni credenciales administrativas.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(f))
const files = [...tracked, ...['dist', 'dist-emulator'].filter(existsSync).flatMap(walk)]
const FORBIDDEN = new Set(['.mp4', '.mov', '.mkv', '.avi', '.webm', '.csv', '.xlsx', '.jpg', '.jpeg', '.png', '.gif', '.pdf', '.db', '.sqlite', '.zip'])
const PATTERNS = [
  [/C\d{3}_V\d{6}/, 'código real de participante'],
  [/\/home\/[a-z]/, 'ruta local'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY/, 'clave privada'],
  [/"type":\s*"service_account"/, 'cuenta de servicio'],
  [/AIza[0-9A-Za-z_-]{30,}/, 'clave de API de Firebase'],
  [/firebase-admin|google-analytics|googletagmanager|@sentry|sentry\.io/i, 'SDK administrativo o analítica'],
]
// Recursos institucionales autorizados: nombre y contenido exactos. Añadir otra
// imagen exige revisarla y anotar aquí su huella.
const BRAND = {
  'favicon-diana.png': '6e102e531bb2d7af2212118e135e07b8428d54118cbc7ad2f40372f7de8acbdf',
  'isotipo-diana.png': 'aa47f96995001095f2a0cbb14dd20e1db1e5bf61d6af838575c991b4418722be',
  'logo-diana.png': '5b286b1f407eeabf4fd171dcc747f5f9df2685b75ea8c6939de57ac35c4f95b3',
}
const isBrand = (file) => {
  const name = /^(?:public|dist|dist-emulator)\/marca\/([\w-]+\.png)$/.exec(file)?.[1]
  return name !== undefined && BRAND[name] === createHash('sha256').update(readFileSync(file)).digest('hex')
}
const problems = []
for (const file of files) {
  // Únicas imágenes admitidas: capturas hechas con el video sintético de las pruebas.
  const synthetic = /^docs\/capturas\/(?:0\.[23]\.0\/|0\.4\.0\/\d+x\d+\/)?[\w-]+\.png$/.test(file)
  if (!synthetic && !isBrand(file) && FORBIDDEN.has(extname(file).toLowerCase())) problems.push(`${file}: tipo de archivo no permitido`)
  if (/(^|\/)\.env(\.local|$)/.test(file)) problems.push(`${file}: configuración local`)
  if (statSync(file).size > 2_000_000) problems.push(`${file}: demasiado grande`)
  // Una compilación de producción sí contiene la configuración pública del SDK.
  if (['package-lock.json', 'scripts/check-privacy.mjs'].includes(file)) continue
  const text = readFileSync(file, 'latin1')
  for (const [pattern, label] of PATTERNS) {
    if (label.startsWith('clave de API') && file.startsWith('dist/')) continue
    if (pattern.test(text)) problems.push(`${file}: ${label}`)
  }
}
console.log(`${files.length} archivos revisados.`)
if (problems.length > 0) { console.error(problems.join('\n')); process.exit(1) }
console.log('Sin material sensible.')
