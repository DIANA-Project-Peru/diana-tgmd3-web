import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { checkNetlify } from './scripts/check-netlify.mjs'

checkNetlify(process.env)

// Solo en modo emulador: cuentas y datos de prueba pasan por el puerto de la
// aplicación, para que baste con un puerto al abrirla desde otro equipo por SSH.
const AUTH = 'http://127.0.0.1:9199'
const emulatorProxy = {
  '/identitytoolkit.googleapis.com': AUTH,
  '/securetoken.googleapis.com': AUTH,
  '/v1/projects': 'http://127.0.0.1:8180',
}

/** Solo con los emuladores: las funciones de Netlify y el simulador de Google, en el mismo origen. */
function localFunctions(): Plugin {
  return {
    name: 'diana-local-functions',
    async configureServer(server) {
      const { startLocalStack } = await server.ssrLoadModule('/scripts/local-stack.ts') as typeof import('./scripts/local-stack.ts')
      const stack = await startLocalStack()
      server.middlewares.use(stack.mock)
      server.middlewares.use(stack.api)
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'emulator' ? [localFunctions()] : [])],
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', port: 5173, proxy: mode === 'emulator' ? emulatorProxy : undefined },
  preview: { host: '127.0.0.1', port: 4173 },
}))
