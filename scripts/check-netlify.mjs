// Detiene la compilación en Netlify si el contexto no cuadra con el entorno.
export function checkNetlify(env) {
  if (env.NETLIFY !== 'true') return
  const missing = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID', 'VITE_APP_ENV'].filter((k) => !env[k])
  if (missing.length > 0) throw new Error(`Faltan variables de entorno en Netlify: ${missing.join(', ')}. Vea docs/10_DESPLIEGUE_NETLIFY.md.`)
  if (env.CONTEXT !== 'production' && env.VITE_APP_ENV === 'production') {
    throw new Error(`El despliegue «${env.CONTEXT}» usa el proyecto de producción. Asigne a ese contexto las variables del proyecto de pruebas.`)
  }
  if (env.VITE_USE_FIREBASE_EMULATORS === 'true') throw new Error('Netlify no puede usar los emuladores.')
}
