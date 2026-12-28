import { useEffect, useState, useSyncExternalStore } from 'react'
import { evaluationTransport } from '../services/evaluations.ts'
import type { Evaluation } from '../domain/model.ts'
import { DraftStore, recoveryKey } from './draftStore.ts'

/** Una única instancia por evaluación abierta. */
export function useDraft(evaluation: Evaluation) {
  const [store] = useState(() => new DraftStore({
    initial: { decisions: evaluation.decisions, evidence: evaluation.evidence, notes: evaluation.notes },
    transport: evaluationTransport(evaluation.evaluation_id),
    storage: evaluation.status === 'draft' ? window.localStorage : null,
    storageKey: recoveryKey(evaluation.rater_uid, evaluation.evaluation_id),
    isOnline: () => navigator.onLine,
  }))
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)

  useEffect(() => {
    if (evaluation.status !== 'draft') return
    store.start()
    const online = () => { void store.flush() }
    const hidden = () => { if (document.visibilityState === 'hidden') void store.flush() }
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', hidden)
      void store.flush()
      store.close()
    }
  }, [store, evaluation.status])

  return { store, ...snapshot }
}

/**
 * Impide editar la misma evaluación en dos pestañas del mismo navegador.
 * null mientras se comprueba.
 */
export function useExclusiveTab(name: string): boolean | null {
  const [owner, setOwner] = useState<boolean | null>(() => ('locks' in navigator ? null : true))
  useEffect(() => {
    if (!('locks' in navigator)) return
    let release = () => {}
    const abort = new AbortController()
    const held = new Promise<void>((resolve) => { release = resolve })
    void navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
      if (lock) { if (!abort.signal.aborted) { setOwner(true); await held } return }
      setOwner(false)
      // Espera su turno: si la otra pestaña se cierra, esta pasa a editar.
      void navigator.locks.request(name, { signal: abort.signal }, async () => { setOwner(true); await held }).catch(() => {})
    })
    return () => { abort.abort(); release() }
  }, [name])
  return owner
}
