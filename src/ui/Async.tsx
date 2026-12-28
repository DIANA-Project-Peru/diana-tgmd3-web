import type { ReactNode } from 'react'

export function Async<T>({ state, children }: { state: { data: T | null; error: string | null; reload: () => void }; children: (data: T) => ReactNode }) {
  return (
    <>
      {state.error && <div className="notice bad" role="alert"><p>{state.error}</p><button type="button" onClick={state.reload}>Reintentar</button></div>}
      {state.data !== null ? children(state.data) : !state.error && <p className="muted" role="status">Cargando…</p>}
    </>
  )
}
