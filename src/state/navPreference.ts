import { useState, useSyncExternalStore } from 'react'
import { browserStorage } from './recovery.ts'

const KEY = 'diana-ui/lista-habilidades'
const subscribe = (notify: () => void) => { window.addEventListener('resize', notify); return () => window.removeEventListener('resize', notify) }

/** Lista de habilidades compacta o ampliada. Sin preferencia guardada, depende del ancho de la ventana. */
export function useCompactNav(): [boolean, () => void] {
  const narrow = useSyncExternalStore(subscribe, () => window.innerWidth < 1500)
  const [saved, setSaved] = useState<string | null>(() => {
    try { return browserStorage()?.getItem(KEY) ?? null } catch { return null }
  })
  const compact = saved === null ? narrow : saved === 'compacta'
  return [compact, () => {
    const next = compact ? 'ampliada' : 'compacta'
    try { browserStorage()?.setItem(KEY, next) } catch { /* solo dura esta sesión */ }
    setSaved(next)
  }]
}
