import { useEffect, useState, useSyncExternalStore } from 'react'
import { evaluationTransport } from '../services/evaluations.ts'
import type { Evaluation } from '../domain/model.ts'
import { ActivityMeter } from './activityMeter.ts'
import { DraftStore } from './draftStore.ts'
import { browserStorage, recoveryKey } from './recovery.ts'

/** Una única instancia por evaluación abierta. */
export function useDraft(evaluation: Evaluation) {
  const [meter] = useState(() => new ActivityMeter())
  const [store] = useState(() => new DraftStore({
    initial: { decisions: evaluation.decisions, evidence: evaluation.evidence, notes: evaluation.notes },
    transport: evaluationTransport(evaluation.evaluation_id, meter),
    storage: evaluation.status === 'draft' ? browserStorage() : null,
    storageKey: recoveryKey(evaluation.rater_uid, evaluation.evaluation_id),
    isOnline: () => navigator.onLine,
  }))
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)

  useEffect(() => {
    if (evaluation.status !== 'draft') return
    store.start()
    const online = () => { void store.flush() }
    const hidden = () => { if (document.visibilityState === 'hidden') { meter.pause(); void store.flush() } else meter.signal() }
    const active = () => meter.signal()
    // Ver el video también es trabajar, aunque no se toque nada.
    const watching = setInterval(() => {
      const video = document.querySelector('video')
      if (document.visibilityState === 'visible' && video && !video.paused) meter.signal()
    }, 5000)
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const
    for (const name of events) window.addEventListener(name, active, { passive: true })
    active()
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      clearInterval(watching)
      for (const name of events) window.removeEventListener(name, active)
      meter.pause()
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', hidden)
      void store.flush()
      store.close()
    }
  }, [store, meter, evaluation.status])

  return { store, meter, ...snapshot }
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
