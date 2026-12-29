import { useSyncExternalStore } from 'react'

const subscribe = (notify: () => void) => {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  return () => { window.removeEventListener('online', notify); window.removeEventListener('offline', notify) }
}
/** Red del equipo según el navegador; el guardado real lo confirma cada evaluación. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine)
