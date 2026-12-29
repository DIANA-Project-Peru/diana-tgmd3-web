const codeOf = (e: unknown) => (e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : '')

const AUTH_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Correo o contraseña incorrectos.',
  'auth/wrong-password': 'Correo o contraseña incorrectos.',
  'auth/user-not-found': 'Correo o contraseña incorrectos.',
  'auth/invalid-email': 'El correo no es válido.',
  'auth/user-disabled': 'La cuenta está deshabilitada.',
  'auth/too-many-requests': 'Demasiados intentos. Espere unos minutos.',
  'auth/network-request-failed': 'No hay conexión con el servidor.',
  'auth/email-already-in-use': 'Ya existe una cuenta con ese correo.',
}

export const isDenied = (e: unknown) => codeOf(e) === 'permission-denied'

/** Firestore Lite informa `unknown` cuando fetch no llega al servidor. */
export function isNetworkError(e: unknown) {
  return ['unavailable', 'unknown', 'deadline-exceeded', 'timeout', 'auth/network-request-failed'].includes(codeOf(e)) || e instanceof TypeError
}

export function errorMessage(e: unknown): string {
  const code = codeOf(e)
  if (AUTH_MESSAGES[code]) return AUTH_MESSAGES[code]
  if (code === 'permission-denied') return 'El servidor rechazó la operación: no tiene permiso o los datos cambiaron.'
  if (code === 'unauthenticated') return 'La sesión caducó. Vuelva a ingresar.'
  if (code === 'resource-exhausted') return 'Se alcanzó la cuota diaria del servidor.'
  if (code === 'timeout') return 'El servidor no respondió a tiempo. Compruebe su conexión y vuelva a intentarlo.'
  if (isNetworkError(e)) return 'No hay conexión con el servidor.'
  return e instanceof Error ? e.message : String(e)
}
