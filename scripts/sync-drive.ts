import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ID_PATTERN } from '../src/domain/model.ts'
import { connect } from './lib/sync/auth.ts'
import { drive } from './lib/sync/drive.ts'
import { registry } from './lib/sync/registry.ts'
import { checkLocal, message, Problem, scan } from './lib/sync/source.ts'

// Por defecto, la carpeta de videos procesados junto al repositorio (../TGMD3_Local/Videos).
const source = fileURLToPath(new URL('../../TGMD3_Local/Videos', import.meta.url))
const string = { type: 'string' } as const
const flag = { type: 'boolean' } as const
async function options(args: string[]) {
  const { values: v } = parseArgs({ args, options: {
    apply: flag, 'dry-run': flag, source: string, remote: string, history: string, rclone: string,
    only: string, 'only-file': string, 'new-version': string, report: string, 'no-registry': flag,
    env: string, 'project-id': string, 'api-key': string, 'admin-email': string, logout: flag,
  } })
  if (v.apply && v['dry-run']) throw new Problem('Elija --apply o --dry-run.')
  const ids = (s: string) => {
    const set = new Set(s.split(/[,\s]+/).filter(Boolean))
    if (!set.size || [...set].some(id => !ID_PATTERN.test(id) || id.includes('__')))
      throw new Problem('Lista de identificadores inválida.')
    return set
  }
  const only = v.only === undefined ? new Set<string>() : ids(v.only)
  if (v['only-file'] !== undefined)
    for (const id of ids(await readFile(v['only-file'], 'utf8'))) only.add(id)
  const versions = v['new-version'] === undefined ? new Set<string>() : ids(v['new-version'])
  const remote = (v.remote ?? 'gdrive:DIANA_TGMD3/Videos').replace(/\/+$/, '')
  const history = (v.history ?? 'gdrive:DIANA_TGMD3/Historico').replace(/\/+$/, '')
  if (!remote || !history || remote === history || remote.startsWith('-') || history.startsWith('-') ||
      (versions.size && remote.split(':')[0] !== history.split(':')[0] && remote.includes(':')))
    throw new Problem('Revise las carpetas de Drive e histórico.')
  return { ...v, remote, history, only, versions, apply: !!v.apply, logout: !!v.logout,
    environment: v.env, project: v['project-id'] ?? process.env.DIANA_FIREBASE_PROJECT_ID ?? '',
    key: v['api-key'] ?? process.env.DIANA_FIREBASE_API_KEY ?? '',
    email: v['admin-email'] ?? process.env.DIANA_ADMIN_EMAIL ?? '' }
}

export async function main(args: string[], request = fetch, log: (s: string) => void = console.log) {
  const errors: string[] = [], warnings: string[] = [], pending: string[] = []
  const fallback = new Set<string>()
  const counts = { new: 0, unchanged: 0, conflict: 0 }
  const items: { id: string; state: string; registry?: string }[] = []
  const report = { validPairs: 0, listed: false, counts, items, errors, warnings, pending, plannedBytes: 0, transferredBytes: 0, md5: [] as string[] }
  let file: string | undefined
  try {
    const opt = await options(args)
    file = opt.report
    const db = opt['no-registry'] && !opt.logout ? undefined : await connect(opt, request)
    if (opt.logout) {
      log('Sesión local eliminada.')
      return 0
    }
    log(opt.apply ? 'Modo de aplicación.' : 'Simulación sin cambios remotos.')
    if (!db) log('Registro no consultado.')
    const pairs = await scan(opt.source ?? source, opt.only, errors, warnings)
    report.validPairs = pairs.length
    const storage = drive(opt.rclone ?? 'rclone', opt.remote, opt.history, fallback)
    const rows = await storage.list()
    report.listed = true
    for (const pair of pairs) {
      const { id, files } = pair
      try {
        const plan = files.map(f => storage.compare(f, rows))
        const version = opt.versions.has(id)
        const reg = db && await registry(db, pair, version)
        const state = plan.some(x => x.old && !x.same) || reg?.blocked ? 'conflict' :
          plan.every(x => x.same) ? 'unchanged' : 'new'
        counts[state]++
        items.push({ id, state, registry: reg?.action })
        if (state === 'conflict' && !version) {
          pending.push(id)
          continue
        }
        const changes = plan.filter(x => !x.same)
        for (const { f } of changes) report.plannedBytes += f.size
        if (!opt.apply) continue
        const ids = plan.map(x => x.same ? x.old!.ID : null)
        try {
          for (const { f, old } of changes) {
            await storage.upload(f, old)
            report.transferredBytes += f.size
          }
          if (changes.length) {
            const after = await storage.list()
            for (const [i, f] of files.entries()) {
              const check = storage.compare(f, after)
              ids[i] = check.same ? check.old!.ID : null
            }
          }
          await Promise.all(files.map(checkLocal))
          if (ids.includes(null)) throw new Problem('Falló la verificación en Drive.')
        } catch (e) {
          errors.push(id + ': ' + message(e))
          await reg?.save([null, null], false)
          continue
        }
        await reg?.save(ids, true)
      } catch (e) {
        errors.push(id + ': ' + message(e))
      }
    }
  } catch (e) {
    errors.push(message(e))
  }
  report.md5 = [...fallback]
  if (file) {
    try {
      await writeFile(file, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 })
    } catch { errors.push('No se pudo escribir el informe.') }
  }
  log(`Pares locales válidos ${report.validPairs}.`)
  if (report.listed) log(`Nuevos ${counts.new}, sin cambios ${counts.unchanged}, conflictos ${counts.conflict}, errores ${errors.length}.`)
  else log(`Sin clasificación remota. Errores ${errors.length}.`)
  log(`Bytes por transferir ${report.plannedBytes}, transferidos ${report.transferredBytes}.`)
  const creates = items.filter(i => i.registry === 'crear').length
  const updates = items.filter(i => i.registry === 'actualizar').length
  if (creates || updates) log(`Plan de registro: ${creates} altas y ${updates} actualizaciones.`)
  if (fallback.size) log(`Comparación MD5 en ${fallback.size} archivos sin SHA-256 remoto.`)
  if (pending.length) log('Conflictos pendientes. Revise y use --new-version ' + pending.join(','))
  for (const line of [...warnings, ...errors]) log(line)
  return errors.length ? 1 : pending.length ? 2 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await main(process.argv.slice(2))
