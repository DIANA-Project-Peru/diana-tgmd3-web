// Formas de abrir los archivos locales. Ninguna los copia ni los sube.

interface DirectoryHandle {
  kind: 'directory'
  name: string
  values(): AsyncIterable<DirectoryHandle | { kind: 'file'; name: string; getFile(): Promise<File> }>
}
type Picker = (options: { id: string; mode: 'read' }) => Promise<DirectoryHandle>

const picker = (): Picker | undefined => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker
export const canPickDirectory = () => typeof picker() === 'function'

const RELEVANT = /\.(mp4|csv)$/i
const MAX_DEPTH = 3

/** MP4 y CSV de una carpeta (y de sus subcarpetas, hasta tres niveles). */
export async function readHandle(dir: DirectoryHandle | FileSystemDirectoryHandle, depth = 0): Promise<File[]> {
  const files: File[] = []
  for await (const entry of (dir as DirectoryHandle).values()) {
    if (entry.kind === 'file') { if (RELEVANT.test(entry.name)) files.push(await entry.getFile()) }
    else if (depth < MAX_DEPTH) files.push(...(await readHandle(entry, depth + 1)))
  }
  return files
}

/** Carpeta con permiso de escritura, para descargar y liberar espacio. null si se cancela. */
export async function pickWritableDirectory(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await (window as unknown as { showDirectoryPicker(o: { id: string; mode: 'readwrite' }): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ id: 'diana-tgmd3', mode: 'readwrite' })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null
    throw e
  }
}

/** null si la persona cancela. */
export async function pickDirectory(): Promise<File[] | null> {
  try {
    return await readHandle(await picker()!({ id: 'diana-tgmd3', mode: 'read' }))
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null
    throw e
  }
}

const fileOf = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject))

async function readEntry(entry: FileSystemEntry, depth = 0): Promise<File[]> {
  if (entry.isFile) return RELEVANT.test(entry.name) ? [await fileOf(entry as FileSystemFileEntry)] : []
  if (depth > MAX_DEPTH) return []
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const files: File[] = []
  for (;;) {
    // readEntries entrega como máximo 100 elementos por llamada.
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
    if (batch.length === 0) return files
    for (const child of batch) files.push(...(await readEntry(child, depth + 1)))
  }
}

export async function filesFromDrop(data: DataTransfer): Promise<File[]> {
  const entries = [...data.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => Boolean(e))
  if (entries.length === 0) return [...data.files]
  return (await Promise.all(entries.map((e) => readEntry(e)))).flat()
}
