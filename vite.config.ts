import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { checkNetlify } from './scripts/check-netlify.mjs'

checkNetlify(process.env)

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
})
