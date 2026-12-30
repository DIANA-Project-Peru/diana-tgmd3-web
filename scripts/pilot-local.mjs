// Entorno piloto local: emuladores con datos persistentes, cuentas de prueba
// (solo si no existen) y servidor Vite. Nunca contacta con Firebase real: el
// proyecto es «demo-*» y todas las direcciones son 127.0.0.1.
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { createConnection } from 'node:net'
import { join } from 'node:path'
import { PASSWORD, seed, USERS, usersExist } from './seed-emulator.mjs'

const PROJECT = 'demo-diana-tgmd3'
const DATA = '.pilot-data'
const [current, incoming] = [join(DATA, 'actual'), join(DATA, 'guardando')]
const HUB = 'http://127.0.0.1:4500'
const KEEP = 5
const SAVE_EVERY = Number(process.env.PILOT_SAVE_SECONDS ?? 120) * 1000

const busy = (port) => new Promise((resolve) => {
  const s = createConnection({ port, host: '127.0.0.1' }, () => { s.destroy(); resolve(true) })
  s.on('error', () => resolve(false))
})
for (const port of [4500, 5173, 8180, 9199]) {
  if (await busy(port)) { console.error(`El puerto ${port} está en uso. Cierre el otro entorno (npm run emulators, test:e2e o pilot:local) y vuelva a intentarlo.`); process.exit(1) }
}

mkdirSync(DATA, { recursive: true, mode: 0o700 })
if (!existsSync(current) && existsSync(incoming)) rmSync(incoming, { recursive: true })
if (existsSync(current)) {
  // Copia de seguridad antes de abrir; conserva las cinco últimas.
  cpSync(current, join(DATA, `respaldo-${new Date().toISOString().slice(0, 19).replaceAll(':', '')}`), { recursive: true })
  for (const old of readdirSync(DATA).filter((d) => d.startsWith('respaldo-')).sort().slice(0, -KEEP)) rmSync(join(DATA, old), { recursive: true })
}

const children = []
// Grupo de procesos propio: Ctrl+C lo recibe este script, que guarda antes de parar.
const start = (command, args) => { const c = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: true }); children.push(c); c.stderr.pipe(process.stderr); return c }
const emulators = start('sh', ['scripts/with-java.sh', 'npx', 'firebase', 'emulators:start', '--project', PROJECT, '--only', 'auth,firestore', ...(existsSync(current) ? ['--import', current] : [])])
let log = ''
emulators.stdout.on('data', (d) => { log += d })
emulators.on('exit', (code) => { if (!stopping) { console.error(log.slice(-1500)); console.error(`Los emuladores se detuvieron (${code}).`); void stop(1) } })

/** Exporta a una carpeta aparte y solo entonces sustituye la anterior. */
let saving = null
const save = () => (saving ??= (async () => {
  rmSync(incoming, { recursive: true, force: true })
  const response = await fetch(`${HUB}/_admin/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: join(process.cwd(), incoming), initiatedBy: 'pilot-local' }) })
  if (!response.ok) throw new Error(await response.text())
  rmSync(current, { recursive: true, force: true })
  renameSync(incoming, current)
})().finally(() => { saving = null }))

let stopping = false
let ready = false
async function stop(code = 0) {
  if (stopping) return
  stopping = true
  if (ready) await save().then(() => console.log('\nEvaluaciones guardadas en .pilot-data/actual.'), (e) => console.error(`\nNo se pudo guardar al salir: ${e.message}. Queda la última copia automática.`))
  for (const c of children) { try { process.kill(-c.pid, 'SIGTERM') } catch { /* ya terminó */ } }
  process.exit(code)
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => void stop())

console.log('Iniciando los emuladores…')
for (let i = 0; i < 240 && !log.includes('All emulators ready'); i += 1) await new Promise((r) => setTimeout(r, 250))
if (!log.includes('All emulators ready')) { console.error(log.slice(-1500)); await stop(1) }
if (await usersExist()) console.log('Se recuperaron las cuentas y evaluaciones anteriores.')
else { await seed(); console.log('Se crearon las cuentas de prueba.') }
ready = true
await save()
setInterval(() => { save().catch((e) => console.error(`Copia automática fallida: ${e.message}`)) }, SAVE_EVERY)

const vite = start('npx', ['vite', '--mode', 'emulator', '--strictPort'])
vite.stdout.pipe(process.stdout)
vite.on('exit', () => { if (!stopping) void stop(1) })
// --drive <carpeta>: publica esa carpeta en el simulador local de Google Drive.
const drive = process.argv.indexOf('--drive')
if (drive > 0 && process.argv[drive + 1]) {
  for (let i = 0; i < 120; i += 1) { if (await fetch('http://127.0.0.1:5173/mock-google/mock/state').then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)) }
  console.log('Publicando la carpeta en el simulador de Google Drive (la primera vez calcula las huellas; puede tardar un minuto)…')
  const publish = spawn('node', ['--import', 'tsx', 'scripts/local-drive.ts', process.argv[drive + 1]], { stdio: 'inherit' })
  await new Promise((resolve) => publish.on('exit', resolve))
}
console.log(`\nAbra http://127.0.0.1:5173 en Chrome o Edge. Contraseña de todas las cuentas: ${PASSWORD}`)
for (const u of USERS) console.log(`  ${`${u.uid}@demo.test`.padEnd(20)} ${u.role}`)
console.log('\nCtrl+C guarda y detiene. Los datos quedan en .pilot-data/ y se recuperan la próxima vez.')
