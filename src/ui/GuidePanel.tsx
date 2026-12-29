import { GUIDANCE_VERSION, guidanceFor, SKILL_GUIDANCE_NOTES } from '../domain/tgmd3/guidance.ts'
import type { CatalogCriterion } from '../domain/tgmd3/catalog.ts'

/** Ayuda neutral bajo demanda. Nunca sugiere una puntuación. */
export function GuidePanel({ criterion, onClose }: { criterion: CatalogCriterion; onClose?: () => void }) {
  const guide = guidanceFor(criterion.id)
  if (!guide) return null
  const note = SKILL_GUIDANCE_NOTES[criterion.skill]
  return (
    <aside className="guide" aria-label={`Qué observar en el criterio ${criterion.number}`}>
      <div className="nav-head"><h3>Qué observar · criterio {criterion.number}</h3>{onClose && <button type="button" onClick={onClose}>Cerrar guía</button>}</div>
      <p><strong>{guide.focus}</strong></p>
      <p>{guide.explanation}</p>
      <dl>
        <div><dt>Fase del movimiento</dt><dd>{guide.phase}</dd></div>
        <div><dt>Señales</dt><dd><ul>{guide.observe.map((x) => <li key={x}>{x}</li>)}</ul></dd></div>
        <div><dt>Condiciones para puntuar 1 (todas)</dt><dd><ul>{criterion.key_conditions.map((x) => <li key={x}>{x}</li>)}</ul></dd></div>
        {guide.confusions.length > 0 && <div><dt>Confusiones frecuentes</dt><dd><ul>{guide.confusions.map((x) => <li key={x}>{x}</li>)}</ul></dd></div>}
        {note && <div><dt>Nota de la habilidad</dt><dd>{note.replaceAll('trial', 'intento')}</dd></div>}
      </dl>
      <p className="hint">{criterion.source_ref}. Guía {GUIDANCE_VERSION}: texto propuesto, sin validación especializada.</p>
    </aside>
  )
}
