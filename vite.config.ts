import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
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

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', port: 5173, proxy: mode === 'emulator' ? emulatorProxy : undefined },
  preview: { host: '127.0.0.1', port: 4173 },
}))
