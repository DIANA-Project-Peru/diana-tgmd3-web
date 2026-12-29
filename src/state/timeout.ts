/** El servidor no respondió. No se sabe si la operación llegó a hacerse. */
class TimeoutError extends Error { readonly code = 'timeout' }

/** Una conexión cortada puede dejar una petición sin respuesta ni error: nunca se espera sin límite. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError('El servidor tarda en responder.')), ms)
    promise.then((v) => { clearTimeout(timer); resolve(v) }, (e) => { clearTimeout(timer); reject(e) })
  })
}
