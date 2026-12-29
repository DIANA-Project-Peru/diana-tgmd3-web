// Firestore Lite: solo lecturas y escrituras REST puntuales. Sin listeners y
// sin caché persistente, así que el SDK no deja anotaciones en el equipo.
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, inMemoryPersistence, initializeAuth, type Auth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore/lite'
import { readFirebaseEnv } from './config.ts'

export const firebaseEnv = readFirebaseEnv(import.meta.env)
const { useEmulators, environment: _environment, ...options } = firebaseEnv
void _environment
// Con el servidor de desarrollo, los emuladores se alcanzan a través de él (ver
// «emulatorProxy» en vite.config.ts); la compilación de pruebas va directa.
const viaDevServer = import.meta.env.DEV
const AUTH_EMULATOR = viaDevServer ? window.location.origin : 'http://127.0.0.1:9199'

const app: FirebaseApp = initializeApp(options)
export const auth: Auth = getAuth(app)
export const db = getFirestore(app)

if (useEmulators) {
  connectAuthEmulator(auth, AUTH_EMULATOR, { disableWarnings: true })
  if (viaDevServer) connectFirestoreEmulator(db, window.location.hostname, Number(window.location.port || 80))
  else connectFirestoreEmulator(db, '127.0.0.1', 8180)
}

/** Sesión aparte, en memoria, para crear cuentas sin cerrar la del administrador. */
export async function withSecondaryAuth<T>(run: (secondary: Auth) => Promise<T>): Promise<T> {
  const secondaryApp = initializeApp(options, `alta-${crypto.randomUUID()}`)
  const secondary = initializeAuth(secondaryApp, { persistence: inMemoryPersistence })
  if (useEmulators) connectAuthEmulator(secondary, AUTH_EMULATOR, { disableWarnings: true })
  try {
    return await run(secondary)
  } finally {
    await deleteApp(secondaryApp)
  }
}
