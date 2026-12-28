// Guardas de entorno: ante una configuración ambigua la aplicación no arranca,
// para que una prueba nunca escriba en la base de datos real.

export interface FirebaseEnv {
  apiKey: string
  authDomain: string
  projectId: string
  appId: string
  /** Qué base de datos es. Se muestra siempre que no sea producción. */
  environment: 'emulator' | 'staging' | 'production'
  useEmulators: boolean
}

export class ConfigError extends Error {}

export function readFirebaseEnv(env: Record<string, unknown>): FirebaseEnv {
  const get = (name: string) => String(env[name] ?? '').trim()
  const config = {
    apiKey: get('VITE_FIREBASE_API_KEY'),
    authDomain: get('VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: get('VITE_FIREBASE_PROJECT_ID'),
    appId: get('VITE_FIREBASE_APP_ID'),
  }
  const flag = get('VITE_USE_FIREBASE_EMULATORS')
  if (!['true', 'false', ''].includes(flag)) throw new ConfigError('VITE_USE_FIREBASE_EMULATORS debe ser true o false.')
  const useEmulators = flag === 'true'
  if (!config.projectId || !config.apiKey) {
    throw new ConfigError('Falta la configuración de Firebase. Copie .env.example a .env.local y complete los valores.')
  }
  const demo = config.projectId.startsWith('demo-')
  if (useEmulators && !demo) throw new ConfigError(`Los emuladores exigen un proyecto «demo-*» y se recibió «${config.projectId}».`)
  if (!useEmulators && demo) throw new ConfigError('Un proyecto «demo-*» solo puede usarse con VITE_USE_FIREBASE_EMULATORS=true.')
  if (env.MODE === 'emulator' && !useEmulators) throw new ConfigError('El modo «emulator» exige VITE_USE_FIREBASE_EMULATORS=true.')
  const declared = get('VITE_APP_ENV')
  if (useEmulators) return { ...config, useEmulators, environment: 'emulator' }
  if (declared !== 'staging' && declared !== 'production') throw new ConfigError('Defina VITE_APP_ENV como staging o production, según el proyecto Firebase.')
  // El desarrollo local nunca trabaja contra producción.
  if (declared === 'production' && env.DEV === true) throw new ConfigError('El servidor de desarrollo no puede usar el proyecto de producción. Use staging o los emuladores.')
  return { ...config, useEmulators, environment: declared }
}
