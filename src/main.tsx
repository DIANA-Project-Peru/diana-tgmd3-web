import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './design/index.css'

const root = createRoot(document.getElementById('root')!)

// Importación diferida: si la configuración es inválida se explica el motivo.
Promise.all([import('./App.tsx'), import('./state/SessionProvider.tsx')])
  .then(([{ App }, { SessionProvider }]) => root.render(<StrictMode><SessionProvider><App /></SessionProvider></StrictMode>))
  .catch((e: unknown) => root.render(
    <main className="login"><div className="login-card"><h1>La aplicación no pudo iniciarse</h1><p>{e instanceof Error ? e.message : 'Error desconocido.'}</p></div></main>,
  ))
