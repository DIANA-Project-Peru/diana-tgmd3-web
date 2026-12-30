import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { askFolderPermission, folderPermission, forgetFolder, loadFolder, saveFolder } from '../drive/folderStore.ts'
import { fingerprint } from '../media/fingerprint.ts'
import { pickDirectory, pickWritableDirectory, readHandle } from '../media/folder.ts'
import { buildInventory, sha256Hex, type LocalItem } from '../media/inventory.ts'
import { LocalFilesContext, type FolderAccess, type LocalFilesApi } from './localFiles.ts'

export function LocalFilesProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const [items, setItems] = useState<LocalItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null)
  const [access, setAccess] = useState<FolderAccess>('none')
  const hashes = useRef(new WeakMap<File, string>())

  const load = useCallback(async (files: Iterable<File>, add = false) => {
    setLoading(true)
    setError(null)
    try {
      const next = await buildInventory(files)
      if (next.length === 0 && !add) setError('No se encontraron archivos MP4 ni CSV en esa selección.')
      setItems((old) => (add ? [...old.filter((o) => !next.some((n) => n.id === o.id)), ...next].sort((a, b) => a.id.localeCompare(b.id, 'es', { numeric: true })) : next))
    } catch {
      setError('No se pudieron leer los archivos seleccionados.')
    } finally {
      setLoading(false)
    }
  }, [])

  const readFolder = useCallback(async (handle: FileSystemDirectoryHandle) => {
    setLoading(true)
    try {
      const files = await readHandle(handle)
      const next = await buildInventory(files)
      setItems(next)
      setError(null)
    } catch {
      setError('No se pudo leer la carpeta. Puede que se haya movido o que el navegador haya retirado el permiso.')
    } finally {
      setLoading(false)
    }
  }, [])

  // Carpeta recordada en este navegador para este usuario.
  useEffect(() => {
    let stop = false
    void loadFolder(uid).then(async (handle) => {
      if (!handle || stop) return
      setFolder(handle)
      const state = await folderPermission(handle).catch(() => 'denied' as PermissionState)
      if (stop) return
      setAccess(state === 'granted' ? 'granted' : 'prompt')
      if (state === 'granted') await readFolder(handle)
    })
    return () => { stop = true }
  }, [uid, readFolder])

  const pick = useCallback(async () => {
    try {
      const files = await pickDirectory()
      if (files) await load(files)
    } catch {
      setError('El navegador no permitió leer la carpeta. Pruebe con «Otra forma de abrir».')
    }
  }, [load])

  const chooseFolder = useCallback(async () => {
    try {
      const handle = await pickWritableDirectory()
      if (!handle) return false
      await saveFolder(uid, handle).catch(() => {})
      setFolder(handle)
      setAccess('granted')
      await readFolder(handle)
      return true
    } catch {
      setError('El navegador no permitió usar esa carpeta. Elija una carpeta propia, por ejemplo «Documentos/DIANA».')
      return false
    }
  }, [uid, readFolder])

  const reconnect = useCallback(async () => {
    if (!folder) return false
    const state = await askFolderPermission(folder).catch(() => 'denied' as PermissionState)
    setAccess(state === 'granted' ? 'granted' : 'prompt')
    if (state === 'granted') await readFolder(folder)
    return state === 'granted'
  }, [folder, readFolder])

  const forget = useCallback(async () => {
    await forgetFolder(uid)
    setFolder(null)
    setAccess('none')
    setItems([])
  }, [uid])

  const refresh = useCallback(async () => { if (folder && access === 'granted') await readFolder(folder) }, [folder, access, readFolder])

  const hash = useCallback<LocalFilesApi['hash']>(async (item, onProgress, signal) => {
    const file = item.video!
    const known = hashes.current.get(file)
    if (known) return known
    const sha = await fingerprint(file, onProgress, signal)
    hashes.current.set(file, sha)
    return sha
  }, [])

  const remember = useCallback((file: File, sha: string) => { hashes.current.set(file, sha) }, [])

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
      items, loading, error, load, pick, hash, recheck, folder, access, chooseFolder, reconnect, forget, refresh, remember,
      find: (id) => byId.get(id),
      cachedHash: (item) => (item.video && hashes.current.get(item.video)) ?? null,
    }
  }, [items, loading, error, load, pick, hash, recheck, folder, access, chooseFolder, reconnect, forget, refresh, remember])

  return <LocalFilesContext value={api}>{children}</LocalFilesContext>
}
