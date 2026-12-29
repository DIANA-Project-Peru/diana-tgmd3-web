import { useMemo, useRef, useState } from 'react'
import { getCatalog } from '../domain/tgmd3/catalog.ts'
import type { SkillId } from '../domain/tgmd3/types.ts'
import { DISCARD_ROLE_LABEL, type Case, type DiscardRole, type SelectionMap, type SkillSelection } from '../domain/model.ts'
import { checkDuration } from '../domain/segmentation/index.ts'
import { decisionsNeeded, segmentsOf, selectionErrors } from '../domain/cases/selection.ts'
import { useCompactNav } from '../state/navPreference.ts'
import { formatTime } from './format.ts'
import { SegmentPlayer, type PlayerHandle } from './SegmentPlayer.tsx'
import { SkillNavigator } from './SkillNavigator.tsx'

interface Props { value: Case; file: File; busy: boolean; error: string | null; onConfirm: (selection: SelectionMap) => void; confirmLabel?: string }

/**
 * Elección de los dos intentos puntuables. No sugiere cuáles elegir y no
 * muestra puntuaciones: la decisión se basa en el protocolo, no en el resultado.
 */
export function SelectionEditor({ value: c, file, busy, error, onConfirm, confirmLabel = 'Confirmar intentos' }: Props) {
  const [selection, setSelection] = useState<SelectionMap>(c.selection)
  const skills = getCatalog(c.catalog_version).skills
  const errors = useMemo(() => selectionErrors(selection, c.segments), [selection, c.segments])
  const [skillId, setSkillId] = useState<SkillId>(() => (Object.keys(errors)[0] as SkillId) ?? skills[0].id)
  const own = segmentsOf(c.segments, skillId)
  const [viewed, setViewed] = useState<string | null>(null)
  const player = useRef<PlayerHandle>(null)
  const [compact, toggleCompact] = useCompactNav()
  const [wide, setWide] = useState(false)
  const view = (id: string) => { if (id === segment?.id) player.current?.restart(); else setViewed(id) }
  /** Los tiempos deben caber en el video también al elegir, no solo al evaluar. */
  const [timing, setTiming] = useState<string | null>(null)
  const current = selection[skillId]
  const skill = skills.find((s) => s.id === skillId)!
  const segment = own.find((s) => s.id === viewed) ?? own[0]
  const update = (change: Partial<SkillSelection>) => setSelection((all) => ({ ...all, [skillId]: { ...all[skillId], ...change } }))
  const pending = Object.keys(errors).length
  const needed = useMemo(() => new Set(decisionsNeeded(c.segments, c.catalog_version)), [c])
  const [everything, setEverything] = useState(needed.size === 0)

  /** Marca o desmarca un segmento y ordena la pareja por tiempo. */
  const choose = (id: string, checked: boolean) => {
    const chosen = own.filter((s) => (s.id === id ? checked : s.id === current.t1 || s.id === current.t2)).map((s) => s.id)
    const discarded = Object.fromEntries(Object.entries(current.discarded).filter(([key]) => !chosen.includes(key)))
    // Con un solo intento conserva su posición original si ya la tenía.
    const [t1, t2] = chosen.length === 1 && current.t2 === chosen[0] ? [null, chosen[0]] : [chosen[0] ?? null, chosen[1] ?? null]
    update({ status: 'administered', t1, t2, discarded })
  }
  const role = (id: string) => (id === current.t1 ? 'Intento 1' : id === current.t2 ? 'Intento 2' : null)

  return (
    <div className={`workspace${wide ? ' wide' : compact ? ' compact' : ''}`}>
      <SkillNavigator
        skills={skills} active={skillId} compact={compact} onToggle={toggleCompact} onSelect={(id) => { setSkillId(id); setViewed(null) }}
        progress={(s) => !everything && !needed.has(s.id) ? null : errors[s.id] ? { text: 'Elegir', state: 'todo', spoken: 'pendiente' } : { text: '', state: 'done', spoken: 'lista' }}
      />
      <div className="work-center">
        <div className="work-title">
          <h2>{skill.name_es}</h2>
          <div className="trials" role="group" aria-label="Repetición en pantalla">
            {own.map((s) => <button key={s.id} type="button" aria-pressed={s.id === segment?.id} onClick={() => view(s.id)}>Repetición {s.repeat}<small>{role(s.id) ?? (current.discarded[s.id] ? 'Descartada' : 'Sin clasificar')}</small></button>)}
          </div>
        </div>
        {segment
          ? <SegmentPlayer ref={player} file={file} fps={c.fps} wide={wide} onWide={() => setWide(!wide)} onDuration={(seconds) => setTiming(checkDuration(c.segments, seconds)[0]?.message ?? null)} segment={{ ...segment, label: `Repetición ${segment.repeat}${role(segment.id) ? ` · ${role(segment.id)}` : ''}` }} />
          : <div className="player-empty">No hay segmentos de {skill.name_es.toLowerCase()} en el CSV.</div>}
        <label className="check"><input type="checkbox" checked={everything} onChange={(e) => setEverything(e.target.checked)} /> Mostrar también las habilidades con dos intentos automáticos</label>
      </div>
      <section className="work-side" aria-label="Elección de intentos">
        <header className="work-head"><h3>Dos intentos de referencia<span>{own.length} {own.length === 1 ? 'repetición' : 'repeticiones'}</span></h3></header>
        <p className="hint">{skill.trial_note_es.replaceAll('trial', 'intento')}</p>
        <p>Vea cada repetición y marque las dos que corresponden a los intentos del protocolo. Indique qué son las demás. <b>No elija por calidad de la ejecución.</b></p>
        <ul className="attempts">
          <li className="head" aria-hidden="true"><span>Repetición</span><span>Intervalo</span><span>Clasificación</span></li>
          {own.map((s) => {
            const chosen = role(s.id)
            const full = Boolean(current.t1 && current.t2) && !chosen
            return (
              <li key={s.id} className={s.id === segment?.id ? 'viewed' : ''}>
                <button type="button" aria-pressed={s.id === segment?.id} onClick={() => view(s.id)}>Ver repetición {s.repeat}</button>
                <span className="muted">{formatTime(s.start)} – {formatTime(s.end)}<br />{(s.end - s.start).toFixed(1).replace('.', ',')} s</span>
                {s.eligibility === 'not_eligible' ? <span className="muted">No elegible según la segmentación</span> : (
                  <label className="check"><input type="checkbox" checked={Boolean(chosen)} disabled={full || current.status === 'not_administered'} onChange={(e) => choose(s.id, e.target.checked)} /> {chosen ?? 'Puntuar'}</label>
                )}
                {!chosen && current.status !== 'not_administered' && (
                  <select aria-label={`Papel de la repetición ${s.repeat}`} value={current.discarded[s.id] ?? ''} onChange={(e) => update({ status: 'administered', discarded: { ...current.discarded, [s.id]: e.target.value as DiscardRole } })}>
                    <option value="" disabled>No se puntúa porque…</option>
                    {Object.entries(DISCARD_ROLE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                )}
              </li>
            )
          })}
        </ul>
        <fieldset>
          <legend>Si falta algún intento</legend>
          <label className="check"><input type="checkbox" checked={current.status === 'not_administered'} onChange={(e) => update(e.target.checked ? { status: 'not_administered', t1: null, t2: null, discarded: {} } : { status: 'pending' })} /> La habilidad no se administró</label>
          {(own.length < 2 || !current.t1 || !current.t2) && current.status !== 'not_administered' && (
            <label className="check"><input type="checkbox" checked={current.status === 'administered'} onChange={(e) => update({ status: e.target.checked ? 'administered' : 'pending' })} /> Se administró, pero falta un intento puntuable</label>
          )}
          <p className="hint">Lo que falte quedará sin puntaje computable; no se registra como 0.</p>
        </fieldset>
        <label className="field">Justificación
          <textarea maxLength={500} value={current.note} onChange={(e) => update({ note: e.target.value })} />
        </label>
        {errors[skillId] && <ul className="todo-list">{errors[skillId].map((e) => <li key={e}>{e}</li>)}</ul>}
        {timing && <p role="alert">{timing} Corrija la segmentación antes de elegir intentos.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="work-foot">
          <span>{pending === 0 ? 'Todas las habilidades están listas.' : `Faltan ${pending} ${pending === 1 ? 'habilidad' : 'habilidades'}.`}</span>
          {errors[skillId] === undefined && pending > 0 && <button type="button" onClick={() => { setSkillId(Object.keys(errors)[0] as SkillId); setViewed(null) }}>Siguiente pendiente</button>}
          <button type="button" className="primary" disabled={pending > 0 || busy || timing !== null} onClick={() => onConfirm(selection)}>{confirmLabel}</button>
        </div>
      </section>
    </div>
  )
}
