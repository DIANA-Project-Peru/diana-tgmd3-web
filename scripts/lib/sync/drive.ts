import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { checkLocal, type Local, Problem } from './source.ts'

interface Remote {
  Name: string
  ID: string
  Size: number
  Hashes?: Record<string, string>
}
function digest(r: Remote, type: string) {
  const hash = Object.entries(r.Hashes ?? {}).find(([k]) => k.toLowerCase().replace('-', '') === type)?.[1]
  return hash?.toLowerCase()
}

export function drive(binary: string, remote: string, history: string, fallback: Set<string>) {
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (key.startsWith('DIANA_')) delete env[key]
  async function run(command: string, ...args: string[]) {
    try {
      return (await promisify(execFile)(binary, [command, ...args], { env, maxBuffer: 32 * 1024 * 1024 })).stdout
    } catch (e) {
      const error = e as { stderr?: string; code?: number }
      if (command === 'lsjson' && error.code === 3 && /directory not found/i.test(error.stderr ?? '')) return '[]'
      if (/socket: operation not permitted|network is unreachable/i.test(error.stderr ?? ''))
        throw new Problem('No hay conexión de red para rclone.')
      throw new Problem('Falló rclone ' + command + '.')
    }
  }
  async function list(folder = remote): Promise<Remote[]> {
    const read = async (hash: string): Promise<Remote[]> =>
      JSON.parse(await run('lsjson', '--files-only', '--hash', '--hash-type', hash, folder))
    const rows = await read('sha256')
    if (rows.some(r => !digest(r, 'sha256') && !digest(r, 'md5'))) {
      const md5 = await read('md5')
      for (const r of rows) {
        if (digest(r, 'sha256')) continue
        const match = md5.find(m => m.ID === r.ID && m.Name === r.Name && m.Size === r.Size)
        if (match) r.Hashes = match.Hashes
      }
    }
    return rows
  }
  function compare(f: Local, rows: Remote[]) {
    const matches = rows.filter(r => r.Name.toLowerCase() === f.name.toLowerCase())
    if (matches.length > 1 || (matches.length && matches[0].Name !== f.name))
      throw new Problem('Nombre ambiguo en Drive: ' + f.name)
    const old = matches[0]
    if (!old) return { f, old: undefined, same: false }
    if (!old.ID) throw new Problem('Falta el ID de Drive.')
    const sha = digest(old, 'sha256'), md5 = digest(old, 'md5')
    if (sha ? !/^[a-f0-9]{64}$/.test(sha) : !/^[a-f0-9]{32}$/.test(md5 ?? ''))
      throw new Problem('Falta una huella verificable en Drive.')
    if (!sha) fallback.add(f.name)
    return { f, old, same: old.Size === f.size && (sha ? sha === f.sha256 : md5 === f.md5) }
  }
  async function upload(f: Local, old?: Remote) {
    await checkLocal(f)
    const dest = remote + '/' + f.name
    if (old) {
      const current = compare(f, await list()).old
      if (!current || current.ID !== old.ID || current.Size !== old.Size ||
          digest(current, 'sha256') !== digest(old, 'sha256') || digest(current, 'md5') !== digest(old, 'md5'))
        throw new Problem('Cambió el archivo remoto.')
      const sha = digest(old, 'sha256') ??
        (await run('hashsum', 'sha256', '--download', dest)).trim().split(/\s/)[0]
      if (!/^[a-f0-9]{64}$/i.test(sha)) throw new Problem('No se pudo identificar la versión anterior.')
      const name = f.name + '__' + sha.toLowerCase().slice(0, 12)
      if ((await list(history)).some(r => r.Name.toLowerCase() === name.toLowerCase()))
        throw new Problem('Ya existe el destino histórico.')
      await run('moveto', '--immutable', dest, history + '/' + name)
      if (!(await list(history)).some(r => r.Name === name && r.ID === old.ID))
        throw new Problem('No se confirmó el ID histórico.')
    }
    await run('copyto', '--immutable', '--checksum', '--retries', '3', '--low-level-retries', '10', f.path, dest)
  }
  return { list, compare, upload }
}
