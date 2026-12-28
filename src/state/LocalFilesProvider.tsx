import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { fingerprint } from '../media/fingerprint.ts'
import { pickDirectory } from '../media/folder.ts'
import { buildInventory, sha256Hex, type LocalItem } from '../media/inventory.ts'
import { LocalFilesContext, type LocalFilesApi } from './localFiles.ts'

export function LocalFilesProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<LocalItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const hashes = useRef(new WeakMap<File, string>())

  const load = useCallback(async (files: Iterable<File>, add = false) => {
    setLoading(true)
    setError(null)
    try {
      const next = await buildInventory(files)
      if (next.length === 0) setError('No se encontraron archivos MP4 ni CSV en esa selección.')
      else setItems((old) => (add ? [...old.filter((o) => !next.some((n) => n.id === o.id)), ...next].sort((a, b) => a.id.localeCompare(b.id, 'es', { numeric: true })) : next))
    } catch {
      setError('No se pudieron leer los archivos seleccionados.')
    } finally {
      setLoading(false)
    }
  }, [])

  const pick = useCallback(async () => {
    try {
      const files = await pickDirectory()
      if (files) await load(files)
    } catch {
      setError('El navegador no permitió leer la carpeta. Pruebe con «Otra forma de abrir».')
    }
  }, [load])

  const hash = useCallback<LocalFilesApi['hash']>(async (item, onProgress, signal) => {
    const file = item.video!
    const known = hashes.current.get(file)
    if (known) return known
    const sha = await fingerprint(file, onProgress, signal)
    hashes.current.set(file, sha)
    return sha
  }, [])

  const recheck = useCallback<LocalFilesApi['recheck']>(async (item) => {
    try {
      const [bytes] = await Promise.all([item.csv!.arrayBuffer(), item.video!.slice(0, 1024).arrayBuffer(), item.video!.slice(-1024).arrayBuffer()])
      if ((await sha256Hex(bytes)) === item.csvSha256) return true
    } catch { /* NotReadableError: cambió o ya no está */ }
    if (item.video) hashes.current.delete(item.video)
    setItems((all) => all.map((i) => (i !== item ? i : { ...i, ready: false, issues: [{ code: 'file_changed', severity: 'error', message: 'El archivo cambió o dejó de estar disponible después de abrirlo. Vuelva a abrir la carpeta.' }, ...i.issues] })))
    return false
  }, [])

  const api = useMemo<LocalFilesApi>(() => {
    const byId = new Map(items.map((i) => [i.id, i]))
    return {
      items, loading, error, load, pick, hash, recheck,
      find: (id) => byId.get(id),
      cachedHash: (item) => (item.video && hashes.current.get(item.video)) ?? null,
    }
  }, [items, loading, error, load, pick, hash, recheck])

  return <LocalFilesContext value={api}>{children}</LocalFilesContext>
}
