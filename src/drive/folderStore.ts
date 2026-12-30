// Recuerda la carpeta DIANA de cada usuario en este navegador. IndexedDB guarda
// solo el identificador de acceso que concede el navegador (FileSystemHandle),
// nunca videos ni CSV. Cada usuario tiene su propia entrada y puede olvidarla.
const DB = 'diana-tgmd3-carpetas'
const STORE = 'carpetas'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally { db.close() }
}

export const canRememberFolder = () => typeof indexedDB !== 'undefined' && 'showDirectoryPicker' in window
export const saveFolder = (uid: string, handle: FileSystemDirectoryHandle) => tx('readwrite', (s) => s.put(handle, uid)).then(() => undefined)
export const loadFolder = (uid: string) => tx<FileSystemDirectoryHandle | undefined>('readonly', (s) => s.get(uid) as IDBRequest<FileSystemDirectoryHandle | undefined>).catch(() => undefined)
export const forgetFolder = (uid: string) => tx('readwrite', (s) => s.delete(uid)).then(() => undefined).catch(() => undefined)

type Permissioned = FileSystemDirectoryHandle & {
  queryPermission(o: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
  requestPermission(o: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
}
export const folderPermission = (h: FileSystemDirectoryHandle, mode: 'read' | 'readwrite' = 'readwrite') => (h as Permissioned).queryPermission({ mode })
/** Debe llamarse desde un clic. */
export const askFolderPermission = (h: FileSystemDirectoryHandle, mode: 'read' | 'readwrite' = 'readwrite') => (h as Permissioned).requestPermission({ mode })
