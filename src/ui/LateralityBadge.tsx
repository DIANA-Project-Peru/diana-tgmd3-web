import type { Laterality, LateralityAspect } from '../domain/model.ts'
import { ASPECT_LABEL, SOURCE_LABEL, valueLabel } from '../domain/tgmd3/laterality.ts'

/** Referencia lateral común del caso. Se muestra solo donde un criterio la necesita. */
export function LateralityBadge({ laterality, aspects }: { laterality: Laterality; aspects: readonly LateralityAspect[] }) {
  if (aspects.length === 0) return null
  const open = (a: LateralityAspect) => laterality[a] !== 'right' && laterality[a] !== 'left'
  return (
    <div className="laterality" data-testid="laterality">
      {aspects.map((a) => (
        <span key={a} className={open(a) ? 'open' : ''} title={SOURCE_LABEL[laterality[`${a}_source`]]}>{ASPECT_LABEL[a]}: <b>{valueLabel(a, laterality[a])}</b></span>
      ))}
      {aspects.some(open) && <details><summary>Protocolo</summary><p>No la deduzca de una sola ejecución: siga el protocolo aprobado.</p></details>}
    </div>
  )
}
