import { Sha256 } from '../domain/sha256.ts'

const CHUNK = 8 * 1024 * 1024
const scope = self as unknown as { onmessage: ((e: MessageEvent<File>) => void) | null; postMessage(m: unknown): void }

scope.onmessage = async ({ data: file }) => {
  try {
    const hash = new Sha256()
    // Lee el trozo siguiente mientras calcula el actual: dos trozos en memoria.
    let next = file.slice(0, CHUNK).arrayBuffer()
    for (let offset = 0; offset < file.size; offset += CHUNK) {
      const bytes = new Uint8Array(await next)
      next = file.slice(offset + CHUNK, offset + 2 * CHUNK).arrayBuffer()
      hash.update(bytes)
      scope.postMessage({ progress: Math.min(1, (offset + CHUNK) / file.size) })
    }
    scope.postMessage({ sha256: hash.digestHex() })
  } catch {
    scope.postMessage({ error: 'No se pudo leer el video completo. Compruebe que el archivo siga disponible.' })
  }
}
