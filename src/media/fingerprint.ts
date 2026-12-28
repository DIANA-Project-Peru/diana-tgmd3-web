/** SHA-256 completo del archivo, en un Web Worker y por trozos. */
export function fingerprint(file: File, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./hash.worker.ts', import.meta.url), { type: 'module' })
    const abort = () => { worker.terminate(); reject(new DOMException('Cancelado', 'AbortError')) }
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    const finish = (run: () => void) => { signal.removeEventListener('abort', abort); worker.terminate(); run() }
    worker.onmessage = ({ data }: MessageEvent<{ progress?: number; sha256?: string; error?: string }>) => {
      if (data.progress !== undefined) onProgress(data.progress)
      else if (data.sha256) { const sha = data.sha256; finish(() => resolve(sha)) }
      else finish(() => reject(new Error(data.error)))
    }
    worker.onerror = () => finish(() => reject(new Error('No se pudo iniciar la verificación del video.')))
    worker.postMessage(file)
  })
}
