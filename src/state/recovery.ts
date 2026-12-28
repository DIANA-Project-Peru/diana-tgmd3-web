// Copia local de cambios sin confirmar. Se usa localStorage porque el volumen
// es pequeño (unos KB) y su escritura es síncrona: queda hecha antes de que la
// pestaña pueda cerrarse. Con IndexedDB la última decisión podría perderse.

export interface RecoveryStorage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export const RECOVERY_PREFIX = 'diana-tgmd3/pendientes/'
export const recoveryKey = (uid: string, evaluationId: string) => `${RECOVERY_PREFIX}${uid}/${evaluationId}`

/** El propio acceso a `localStorage` lanza si el navegador lo bloquea. */
export function browserStorage(): RecoveryStorage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** Claves pendientes de un usuario; las de otros no se leen ni se cuentan. */
export function pendingKeys(uid: string): string[] {
  try {
    return Object.keys(browserStorage() ?? {}).filter((k) => k.startsWith(`${RECOVERY_PREFIX}${uid}/`))
  } catch {
    return []
  }
}

export function forget(key: string) {
  try { browserStorage()?.removeItem(key) } catch { /* sin acceso: no hay nada que borrar */ }
}

/** Cambios de la evaluación abierta que no tienen copia local. Lo consulta el cierre de sesión. */
export const memoryOnly = { count: 0 }
