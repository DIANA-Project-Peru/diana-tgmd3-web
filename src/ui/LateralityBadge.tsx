import type { Laterality, LateralityAspect } from '../domain/model.ts'
import { ASPECT_LABEL, SOURCE_LABEL, valueLabel } from '../domain/tgmd3/laterality.ts'

/** Referencia lateral común del caso. Se muestra solo donde un criterio la necesita. */
export function LateralityBadge({ laterality, aspects }: { laterality: Laterality; aspects: readonly LateralityAspect[] }) {
  if (aspects.length === 0) return null
  const unresolved = aspects.some((a) => laterality[a] !== 'right' && laterality[a] !== 'left')
  return (
    <div className={`laterality${unresolved ? ' unresolved' : ''}`} data-testid="laterality">
      {aspects.map((a) => (
        <span key={a} title={SOURCE_LABEL[laterality[`${a}_source`]]}>{ASPECT_LABEL[a]}: <b>{valueLabel(a, laterality[a])}</b></span>
      ))}
      {unresolved && <small>No deduzca la preferencia de una sola ejecución. Siga el protocolo aprobado o consulte a su supervisor.</small>}
    </div>
  )
}
