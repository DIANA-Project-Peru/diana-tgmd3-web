import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../firebase/errors.ts'

/** Carga puntual con recarga manual. `load` debe ser estable (useCallback). */
export function useAsync<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true })
  const turn = useRef(0)
  const run = useCallback(async () => {
    const mine = ++turn.current
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const data = await load()
      if (mine === turn.current) setState({ data, error: null, loading: false })
    } catch (e) {
      if (mine === turn.current) setState((s) => ({ ...s, error: errorMessage(e), loading: false }))
    }
  }, [load])
  useEffect(() => {
    void run()
    const counter = turn
    return () => { counter.current += 1 }
  }, [run])
  return { ...state, reload: run }
}

/** Ejecuta una acción mostrando ocupado y error. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async (action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, run, clear: useCallback(() => setError(null), []) }
}
