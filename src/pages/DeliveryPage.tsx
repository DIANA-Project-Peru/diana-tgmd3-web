import { useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { isDenied } from '../firebase/errors.ts'
import { getDelivery } from '../services/deliveries.ts'
import { useProfile } from '../state/session.ts'
import { useAsync } from '../state/useAsync.ts'
import { EmptyState } from '../ui/EmptyState.tsx'
import { RaterHome } from './RaterHome.tsx'

/**
 * Enlace personal de entrega. El identificador solo localiza la entrega: las
 * reglas solo dejan leerla a su destinatario, así que un enlace reenviado no
 * muestra nada a otra persona. Las descargas vuelven a autorizarse en el servidor.
 */
export function DeliveryPage() {
  const { id = '' } = useParams()
  const { uid } = useProfile()
  const state = useAsync(useCallback(async () => {
    try {
      const d = await getDelivery(id)
      return d && d.rater_uid === uid && d.status === 'active' ? d : null
    } catch (e) {
      if (isDenied(e)) return null
      throw e
    }
  }, [id, uid]))
  if (state.error) return <main className="page"><p role="alert" className="notice bad">{state.error}</p></main>
  if (state.data === undefined || (state.data === null && state.loading)) return <main className="page"><p className="muted" role="status">Comprobando la entrega…</p></main>
  if (state.data === null) {
    return (
      <main className="page">
        <EmptyState title="Este enlace no está disponible para su cuenta" action={<Link className="button primary" to="/evaluaciones">Ir a Mis evaluaciones</Link>}>
          El enlace de entrega es personal. Puede que pertenezca a otra persona, que se haya regenerado o que se haya revocado. Si cree que es un error, pida al administrador un enlace nuevo.
        </EmptyState>
      </main>
    )
  }
  return <RaterHome delivery={state.data} />
}
