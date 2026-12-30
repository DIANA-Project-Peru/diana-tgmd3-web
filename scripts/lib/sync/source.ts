import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { ID_PATTERN, caseIdFor } from '../../../src/domain/model.ts'
import { readSegmentation, type Segmentation } from '../../../src/domain/segmentation/index.ts'
import { parseCsv } from '../../../src/domain/segmentation/csv.ts'
import { materialIdFor } from '../../../src/domain/distribution/types.ts'

export class Problem extends Error {}
export function message(e: unknown) {
  return e instanceof Problem ? e.message : 'Error de lectura o comunicación.'
}

export async function savePrivate(path: string, data: object) {
  const tmp = path + '.' + randomUUID()
  await writeFile(tmp, JSON.stringify(data), { mode: 0o600, flag: 'wx' })
  await rename(tmp, path)
}

export interface Local {
  name: string
  path: string
  size: number
  mtimeMs: number
  sha256: string
  md5: string
}
export interface Pair {
  id: string
  material: string
  files: [Local, Local]
  segmentation: Segmentation
  issues: string[]
}

export async function checkLocal(f: Local) {
  const info = await stat(f.path)
  if (info.size !== f.size || info.mtimeMs !== f.mtimeMs) throw new Problem('Archivo modificado durante la lectura.')
}

type Hashes = Pick<Local, 'sha256' | 'md5'>
async function fingerprint(path: string, name: string, cache: Record<string, Hashes>): Promise<Local> {
  const { size, mtimeMs } = await stat(path)
  if (!size) throw new Problem('Archivo vacío.')
  if (name.endsWith('.csv') && size > 2_000_000) throw new Problem('CSV mayor de 2 MB.')
  const key = JSON.stringify([path, size, mtimeMs])
  if (!/^[a-f0-9]{64}$/.test(cache[key]?.sha256) || !/^[a-f0-9]{32}$/.test(cache[key]?.md5)) {
    const sha = createHash('sha256'), md5 = createHash('md5')
    for await (const chunk of createReadStream(path)) {
      sha.update(chunk)
      md5.update(chunk)
    }
    cache[key] = { sha256: sha.digest('hex'), md5: md5.digest('hex') }
  }
  const f = { path, name, size, mtimeMs, ...cache[key] }
  await checkLocal(f)
  return f
}

export async function scan(source: string, only: Set<string>, errors: string[], warnings: string[]) {
  const dir = join(homedir(), '.cache/diana-tgmd3')
  const path = join(dir, 'hashes.json')
  let cache: Record<string, Hashes> = {}
  try {
    const data = JSON.parse(await readFile(path, 'utf8'))
    if (data && typeof data === 'object' && !Array.isArray(data)) cache = data
  } catch { /* Cold cache */ }
  const groups = new Map<string, string[]>()
  for (const f of await readdir(source, { withFileTypes: true })) {
    if (!f.isFile() || !/\.(mp4|csv)$/i.test(f.name)) continue
    const key = f.name.slice(0, -4).toLowerCase()
    groups.set(key, [...(groups.get(key) ?? []), f.name])
  }
  const pairs: Pair[] = []
  const hashes = new Map<string, string[]>()
  const found = new Set<string>()
  for (const names of groups.values()) {
    const ids = new Set(names.map(n => n.slice(0, -4)))
    if (only.size && ![...ids].some(id => only.has(id))) continue
    for (const id of ids) found.add(id)
    const id = names[0].slice(0, -4)
    try {
      // Keep the video component unambiguous in downstream case IDs.
      if (!ID_PATTERN.test(id) || caseIdFor('sync', id, 1).split('__').length !== 3)
        throw new Problem('Nombre inválido.')
      if (ids.size > 1 || new Set(names.map(n => n.toLowerCase())).size !== names.length)
        throw new Problem('Nombre duplicado (mayúsculas/minúsculas).')
      if (names.length !== 2) throw new Problem('Archivo huérfano.')
      const file = (ext: string) => fingerprint(resolve(source, names.find(n => n.toLowerCase().endsWith(ext))!), id + ext, cache)
      const csv = await file('.csv')
      const bytes = await readFile(csv.path)
      await checkLocal(csv)
      let text: string
      try {
        text = new TextDecoder('utf8', { fatal: true }).decode(bytes)
      } catch {
        throw new Problem('CSV inválido (UTF-8).')
      }
      const { segmentation, issues } = readSegmentation(text, id)
      if (!segmentation || issues.some(i => i.severity === 'error'))
        throw new Problem('CSV inválido (' + issues.filter(i => i.severity === 'error').map(i => i.code).slice(0, 3).join(', ') + ').')
      if (segmentation.segments.length > 400) throw new Problem('Más de 400 segmentos.')
      const video = await file('.mp4')
      hashes.set(video.sha256, [...(hashes.get(video.sha256) ?? []), id])
      // The app maps source_sha256 to video_sha256. Also check the literal column.
      const [header, ...rows] = parseCsv(text)
      const col = header.indexOf('video_sha256')
      if ((segmentation.video_sha256 && segmentation.video_sha256 !== video.sha256) ||
          rows.some(r => r[col] && r[col].toLowerCase() !== video.sha256))
        throw new Problem('La huella del video no coincide con el CSV.')
      pairs.push({ id, files: [video, csv], material: materialIdFor(id, video.sha256, csv.sha256),
        segmentation, issues: issues.map(i => i.message).slice(0, 200) })
    } catch (e) {
      errors.push(id + ': ' + message(e))
    }
  }
  for (const id of only) if (!found.has(id)) errors.push(id + ': No encontrado.')
  for (const ids of hashes.values()) if (ids.length > 1) errors.push('MP4 duplicado: ' + ids.join(', '))
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await savePrivate(path, cache)
  } catch { warnings.push('No se pudo guardar la caché local.') }
  return pairs.filter(p => hashes.get(p.files[0].sha256)!.length === 1)
}
