import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker, useNavigate } from 'react-router-dom'
import { getCatalog, parseSlotKey, slotKey, type CatalogSkill } from '../domain/tgmd3/catalog.ts'
import { NOT_OBSERVABLE_REASONS, TRIAL_KEYS, type Decision, type NotObservableReason, type SkillId, type SlotKey, type TrialKey } from '../domain/tgmd3/types.ts'
import type { Assignment, Case, Evaluation, UserProfile } from '../domain/model.ts'
import { lateralityOf, skillNeedsLaterality } from '../domain/tgmd3/laterality.ts'
import { checkDuration } from '../domain/segmentation/index.ts'
import { criterionRows, fromEvaluation, skillRows, toCsv, toJson } from '../domain/export/export.ts'
import { reportProgress, submitEvaluation } from '../services/evaluations.ts'
import { reportIncident } from '../services/assignments.ts'
import { useAction } from '../state/useAsync.ts'
import { useDraft, useExclusiveTab } from '../state/useDraft.ts'
import { memoryOnly } from '../state/recovery.ts'
import { SAVE_LABEL, type Conflict, type Patch } from '../state/draftStore.ts'
import { DataTable } from './DataTable.tsx'
import { Dialog, ReasonDialog } from './Dialog.tsx'
import { EvaluationSummary } from './EvaluationSummary.tsx'
import { LateralityBadge } from './LateralityBadge.tsx'
import { GuidePanel } from './GuidePanel.tsx'
import { Icon } from './Icon.tsx'
import { SegmentPlayer, type PlayerHandle } from './SegmentPlayer.tsx'
import { SkillNavigator } from './SkillNavigator.tsx'
import { useCompactNav } from '../state/navPreference.ts'
import { download, formatDate, formatTime, REASON_LABEL } from './format.ts'
import { ignoresShortcut, SHORTCUTS } from './shortcuts.ts'

interface Props { profile: UserProfile; assignment: Assignment; value: Case; evaluation: Evaluation; file: File | null; onSubmitted: () => void }

const TRIAL_NAME: Record<TrialKey, string> = { t1: 'Intento 1', t2: 'Intento 2' }

export function EvaluationView({ profile, assignment, value: c, evaluation, file, onSubmitted }: Props) {
  const navigate = useNavigate()
  const { store, meter, draft, status, conflicts, error, pendingCount, recoverable } = useDraft(evaluation)
  const owner = useExclusiveTab(`diana-tgmd3/${evaluation.evaluation_id}`)
  const submitted = evaluation.status === 'submitted'
  const [timing, setTiming] = useState<string | null>(null)
  const editable = !submitted && owner === true && file !== null && timing === null
  const skills = useMemo(() => getCatalog(c.catalog_version).skills, [c.catalog_version])
  const required = useMemo(() => new Set<string>(c.required_slots), [c.required_slots])
  const { decisions, evidence, notes } = draft

  const trialsOf = useCallback((s: CatalogSkill) => TRIAL_KEYS.filter((t) => required.has(slotKey(s.criteria[0].id, t))), [required])
  const missingIn = useCallback((s: CatalogSkill) => trialsOf(s).flatMap((t) => s.criteria.filter((x) => !decisions[slotKey(x.id, t)])).length, [trialsOf, decisions])
  const decided = c.required_slots.filter((s) => decisions[s]).length
  const total = c.required_slots.length

  const [index, setIndex] = useState(() => {
    const first = skills.findIndex((s) => missingIn(s) > 0)
    return first < 0 ? 0 : first
  })
  const skill = skills[index]
  const trials = trialsOf(skill)
  const [trial, setTrial] = useState<TrialKey>('t1')
  const [row, setRow] = useState(0)
  const [guide, setGuide] = useState(false)
  const [compact, toggleCompact] = useCompactNav()
  const [wide, setWide] = useState(false)
  /** Aviso tras pulsar una casilla del intento que no estaba en pantalla. */
  const [switched, setSwitched] = useState(false)
  const [asking, setAsking] = useState<{ slots: SlotKey[]; title: string } | null>(null)
  const [dialog, setDialog] = useState<'summary' | 'shortcuts' | 'incident' | null>(submitted ? 'summary' : null)
  const player = useRef<PlayerHandle>(null)
  const side = useRef<HTMLElement>(null)
  const action = useAction()
  const activeTrial = trials.includes(trial) ? trial : trials[0]
  const segment = activeTrial ? c.segments.find((s) => s.id === c.selection[skill.id][activeTrial]) : undefined
  const slotAt = (r: number, t: TrialKey) => slotKey(skill.criteria[r].id, t)

  // Avance para supervisión: solo el recuento, cada 5 decisiones confirmadas y al salir.
  const reported = useRef(assignment.decided)
  const latest = useRef({ decided, status })
  useEffect(() => { latest.current = { decided, status } }, [decided, status])
  const report = useCallback(() => {
    if (submitted || latest.current.status !== 'saved' || latest.current.decided === reported.current) return
    const value = latest.current.decided
    reported.current = value
    reportProgress(assignment.assignment_id, value).catch(() => { reported.current = -1 })
  }, [submitted, assignment.assignment_id])
  useEffect(() => { if (status === 'saved' && Math.abs(decided - reported.current) >= 5) report() }, [status, decided, report])
  useEffect(() => () => report(), [report])

  useEffect(() => {
    if (pendingCount === 0) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pendingCount])

  useEffect(() => { memoryOnly.count = submitted || recoverable ? 0 : pendingCount; return () => { memoryOnly.count = 0 } }, [submitted, recoverable, pendingCount])
  // Sin copia local, salir de la página perdería los cambios sin confirmar.
  const blocker = useBlocker(!submitted && !recoverable && pendingCount > 0)

  const go = (next: number) => {
    if (next < 0 || next >= skills.length) return
    setIndex(next)
    side.current?.scrollTo?.(0, 0)
    setTrial('t1')
    setRow(0)
    setAsking(null)
    setSwitched(false)
  }

  const decide = (slots: SlotKey[], value: Decision | null, comment?: string) => {
    if (!editable) return
    const patch: Patch = slots.flatMap((slot) => {
      const changes: Patch = [{ field: 'decisions', key: slot, value }]
      if (value === null && evidence[slot] !== undefined) changes.push({ field: 'evidence', key: slot, value: null })
      if (comment) changes.push({ field: 'notes', key: slot, value: comment })
      return changes
    })
    store.set(patch)
    setAsking(null)
    setSwitched(false)
  }

  /** Tras una tecla de decisión: criterio siguiente y, al terminar el intento 1, el 2. */
  const advance = () => {
    if (row < skill.criteria.length - 1) setRow(row + 1)
    else if (activeTrial === 't1' && trials.includes('t2')) { setTrial('t2'); setRow(0) }
  }

  /**
   * Solo se puntúa el intento que se está viendo. Pulsar una casilla del otro
   * lo pone en pantalla; la decisión exige un segundo clic.
   */
  const onScreen = (t: TrialKey) => { if (t === activeTrial) return true; setSwitched(true); return false }

  const ask = (slots: SlotKey[], title: string) => { if (editable) setAsking({ slots, title }) }
  const markEvidence = () => {
    if (!editable || !activeTrial || !player.current) return
    store.set([{ field: 'evidence', key: slotAt(row, activeTrial), value: Math.round(player.current.time() * 1000) / 1000 }])
  }

  const onKey = (e: KeyboardEvent) => {
    if (ignoresShortcut(e)) return
    const p = player.current
    if (asking) {
      const n = Number(e.key)
      if (e.key === 'Escape') setAsking(null)
      else if (!e.repeat && n >= 1 && n <= NOT_OBSERVABLE_REASONS.length - 1) { decide(asking.slots, `NO:${NOT_OBSERVABLE_REASONS[n - 1]}`); if (asking.slots.length === 1) advance() }
      else return
      return e.preventDefault()
    }
    const repeatable: Record<string, () => void> = {
      ArrowLeft: () => (e.shiftKey ? p?.step(-1) : p?.skip(-0.5)),
      ArrowRight: () => (e.shiftKey ? p?.step(1) : p?.skip(0.5)),
      ',': () => p?.step(-1), '.': () => p?.step(1),
      ArrowUp: () => setRow(Math.max(0, row - 1)),
      ArrowDown: () => setRow(Math.min(skill.criteria.length - 1, row + 1)),
    }
    const current = activeTrial && editable ? slotAt(row, activeTrial) : null
    const single: Record<string, () => void> = {
      ' ': () => p?.toggle(), r: () => p?.restart(), l: () => p?.toggleLoop(), f: () => p?.toggleFullscreen(),
      '-': () => p?.changeSpeed(-1), '+': () => p?.changeSpeed(1), '=': () => p?.changeSpeed(1),
      a: () => { if (trials.includes('t1')) setTrial('t1'); setSwitched(false) }, d: () => { if (trials.includes('t2')) setTrial('t2') },
      1: () => { if (current) { decide([current], '1'); advance() } },
      0: () => { if (current) { decide([current], '0'); advance() } },
      n: () => { if (current) ask([current], `Criterio ${row + 1} · ${TRIAL_NAME[activeTrial]}`) },
      Backspace: () => { if (current && decisions[current]) decide([current], null) },
      m: markEvidence, h: () => setGuide((g) => !g), v: () => setWide((w) => !w), '?': () => setDialog('shortcuts'),
      PageUp: () => go(index - 1), PageDown: () => go(index + 1),
    }
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    const run = repeatable[key] ?? (e.repeat ? undefined : single[key])
    if (run) { e.preventDefault(); run() }
    else if (single[key]) e.preventDefault()
  }
  const handler = useRef(onKey)
  useEffect(() => { handler.current = onKey })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => handler.current(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const unobserved = c.required_slots.filter((s) => decisions[s]?.startsWith('NO:'))
  const uncommented = c.required_slots.filter((s) => decisions[s] === 'NO:other' && !notes[s]?.trim())
  const submit = () => action.run(async () => {
    if (!(await store.flush())) throw new Error('Hay cambios sin guardar. Espere a que aparezca «Guardado».')
    await submitEvaluation(profile, assignment, evaluation.evaluation_id, decided, meter)
    reported.current = decided
    onSubmitted()
  })
  const records = [fromEvaluation(evaluation, c, c.status === 'active' ? null : 'case_superseded')]
  const context = () => ({ exported_at: new Date().toISOString() })
  const base = `${c.video_id}_${assignment.rater_code}_r${evaluation.revision}`
  const labelOf = (conflict: Conflict) => {
    const m = /^(.+)__c(\d+)__(t[12])$/.exec(conflict.key)
    const name = skills.find((s) => s.id === (m ? m[1] : conflict.key))?.name_es ?? conflict.key
    const what = { decisions: 'decisión', evidence: 'instante', notes: 'nota' }[conflict.field]
    return m ? `${name}, criterio ${m[2]}, ${TRIAL_NAME[m[3] as TrialKey].toLowerCase()} (${what})` : `${name} (${what})`
  }

  return (
    // Los clics de ratón no dejan el foco en los botones: Espacio siempre controla el video.
    <div className="evaluation" onMouseDown={(e) => {
      if (!(e.target as HTMLElement).closest('button')) return
      e.preventDefault()
      // Si se estaba escribiendo una nota, deja de recibir las teclas.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    }}>
      <div className="work-top">
        <button type="button" onClick={() => navigate('/evaluaciones')}>← Mis evaluaciones</button>
        <strong>{c.video_id}</strong>
        <span className="progress"><progress max={total} value={decided} aria-label="Avance" /> <span data-testid="decided">{decided} de {total}</span></span>
        <span className={`save ${submitted ? 'saved' : status}`} role="status" data-testid="save-status">{submitted ? `Enviada el ${formatDate(evaluation.submitted_at)}` : SAVE_LABEL[status]}</span>
        {!submitted && (status === 'error' || status === 'offline' || status === 'unprotected') && <button type="button" onClick={() => void store.flush()}>Reintentar</button>}
        <span className="spacer" />
        <button type="button" onClick={() => setDialog('shortcuts')}>Atajos (?)</button>
        {!submitted && <button type="button" onClick={() => setDialog('incident')}><Icon name="flag" />Informar incidencia</button>}
        <button type="button" className={decided === total || submitted ? 'primary' : ''} onClick={() => setDialog('summary')}>{submitted ? 'Ver resumen' : 'Revisar y enviar'}</button>
      </div>
      {owner === false && <p className="banner bad" role="alert">Esta evaluación está abierta en otra pestaña. Aquí es de solo lectura; al cerrar la otra podrá continuar.</p>}
      {timing && <p className="banner bad" role="alert">{timing} No se puede evaluar con estos tiempos: informe la incidencia a su administrador.</p>}
      {error && status !== 'saved' && !submitted && <p className="banner" role="alert">{error} {recoverable ? 'Sus cambios se conservan en este equipo hasta que se guarden.' : 'Sus cambios están solo en esta pestaña.'}</p>}
      {!recoverable && !submitted && (
        <p className="banner bad" role="alert" data-testid="unprotected">Recuperación local no disponible: este navegador no puede conservar una copia si se cierra. {pendingCount > 0 ? `Hay ${pendingCount} cambios solo en memoria; no cierre esta pestaña hasta ver «Guardado».` : 'Puede seguir mientras haya conexión.'}
          {pendingCount > 0 && <> <button type="button" onClick={() => download(`${c.video_id}_${assignment.rater_code}_r${evaluation.revision}_respaldo.json`, store.backup(), 'application/json')}>Descargar respaldo</button></>}</p>
      )}
      {assignment.revision > 1 && !submitted && <p className="banner">Evaluación reabierta (revisión {assignment.revision}): {assignment.reopen_reason}</p>}

      <div className={`workspace${guide ? ' guided' : wide ? ' wide' : compact ? ' compact' : ''}`}>
        {guide ? <div className="work-nav"><GuidePanel criterion={skill.criteria[row]} onClose={() => setGuide(false)} /></div> : (
          <SkillNavigator
            skills={skills} active={skill.id} compact={compact} onToggle={toggleCompact} onSelect={(id) => go(skills.findIndex((s) => s.id === id))}
            progress={(s) => {
              const count = trialsOf(s).length * s.criteria.length
              const missing = missingIn(s)
              return count === 0 ? { text: '—', state: 'none', spoken: 'sin intentos' } : { text: `${count - missing}/${count}`, state: missing === 0 ? 'done' : 'todo', spoken: missing === 0 ? 'completa' : 'pendiente' }
            }}
          />
        )}

        <div className="work-center">
          <div className="work-title">
            <h2>{index + 1}. {skill.name_es}</h2>
            <div className="trials" role="group" aria-label="Intento en pantalla">
              {trials.map((t) => {
                const s = c.segments.find((x) => x.id === c.selection[skill.id][t])
                return s && <button key={t} type="button" aria-pressed={activeTrial === t} title={activeTrial === t ? 'Volver a ver desde el inicio' : undefined} onClick={() => { if (activeTrial === t) player.current?.restart(); else { setTrial(t); setSwitched(false) } }}>{TRIAL_NAME[t]}<small>Repetición {s.repeat} · {formatTime(s.start)}</small></button>
              })}
            </div>
          </div>
          {file && segment ? (
            <SegmentPlayer
              ref={player} file={file} fps={c.fps} segment={{ id: segment.id, start: segment.start, end: segment.end, label: `${skill.name_es} · ${TRIAL_NAME[activeTrial]}` }}
              onDuration={(seconds) => setTiming(checkDuration(c.segments, seconds)[0]?.message ?? null)}
              wide={wide} onWide={() => { setGuide(false); setWide(!wide || guide) }}
              marks={skill.criteria.flatMap((x, r) => { const time = evidence[slotKey(x.id, activeTrial)]; return time === undefined ? [] : [{ time, text: String(x.number), label: `Criterio ${x.number}`, active: r === row }] })}
            />
          ) : <div className="player-empty">{file ? 'No hay un intento puntuable de esta habilidad.' : 'Abra la carpeta de videos en «Mis evaluaciones» para ver las ejecuciones.'}</div>}
        </div>

        <section className="work-side" ref={side} aria-label={`Criterios de ${skill.name_es}`}>
          <header className="work-head">
            <h3>Criterios TGMD-3<span>{trials.length * skill.criteria.length - missingIn(skill)}/{trials.length * skill.criteria.length}</span></h3>
            <button type="button" aria-pressed={guide} onClick={() => setGuide(!guide)}><Icon name="observe" />Qué observar (H)</button>
          </header>
          <p className="hint">{skill.trial_note_es.replaceAll('trial', 'intento')}</p>
          <LateralityBadge laterality={lateralityOf(c)} aspects={skillNeedsLaterality(skill.id, skill.criteria)} />
          <table className={`criteria watching-${activeTrial ?? 'none'}`}>
            <thead>
              <tr>
                <th scope="col">Criterio</th>
                {TRIAL_KEYS.map((t) => (
                  <th key={t} scope="col">
                    {trials.includes(t) ? <button type="button" aria-pressed={activeTrial === t} onClick={() => { if (activeTrial === t) player.current?.restart(); else { setTrial(t); setSwitched(false) } }}>{TRIAL_NAME[t]}<small>{activeTrial === t ? 'en pantalla' : 'ver'}</small></button> : TRIAL_NAME[t]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {skill.criteria.map((criterion, r) => (
                <tr key={criterion.id} className={r === row ? 'active' : ''}>
                  <th scope="row" onClick={() => setRow(r)}><b>{criterion.number}</b><span>{criterion.es_text}</span></th>
                  {TRIAL_KEYS.map((t) => {
                    if (!trials.includes(t)) return <td key={t} className="absent">{c.selection[skill.id].status === 'not_administered' ? 'No administrada' : 'Intento ausente'}</td>
                    const slot = slotKey(criterion.id, t)
                    const value = decisions[slot]
                    const name = `Criterio ${criterion.number}, ${TRIAL_NAME[t].toLowerCase()}`
                    const focus = () => { setRow(r); setTrial(t) }
                    return (
                      <td key={t} className={r === row && t === activeTrial ? 'current' : ''} onClick={focus}>
                        <div className={`choice${t === activeTrial ? '' : ' off'}`} role="group" aria-label={name} title={t === activeTrial ? undefined : `Pulse para ver el ${TRIAL_NAME[t].toLowerCase()} y puntuarlo`}>
                          {(['1', '0'] as const).map((v) => (
                            <button key={v} type="button" data-slot={slot} className={`d${v}`} aria-pressed={value === v} aria-label={`${name}: ${v === '1' ? 'cumple' : 'no cumple'}`} disabled={!editable} onClick={() => { if (onScreen(t)) decide([slot], value === v ? null : v) }}>{v}</button>
                          ))}
                          <button type="button" className="dn" aria-pressed={value?.startsWith('NO:') ?? false} aria-label={`${name}: no observable`} disabled={!editable} onClick={() => { if (onScreen(t)) { if (value?.startsWith('NO:')) decide([slot], null); else ask([slot], `Criterio ${criterion.number} · ${TRIAL_NAME[t]}`) } }}>NO</button>
                        </div>
                        {value?.startsWith('NO:') && <small>{REASON_LABEL[value.slice(3) as NotObservableReason]}{notes[slot] ? `: ${notes[slot]}` : ''}</small>}
                        {evidence[slot] !== undefined && segment && (
                          <small><button type="button" className="link" onClick={() => { focus(); setTimeout(() => player.current?.seek(evidence[slot]!), 60) }}>Instante {(evidence[slot]! - (c.segments.find((s) => s.id === c.selection[skill.id][t])?.start ?? 0)).toFixed(2).replace('.', ',')} s</button>
                            {editable && <button type="button" className="link" aria-label={`Quitar instante de ${name}`} onClick={() => store.set([{ field: 'evidence', key: slot, value: null }])}>quitar</button>}</small>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className={`legend${switched ? ' now' : ''}`} role="status">{switched && activeTrial ? `Ahora ve el ${TRIAL_NAME[activeTrial].toLowerCase()}. Obsérvelo y pulse de nuevo para puntuarlo.` : <><b>1</b> cumple · <b>0</b> no cumple · <b>NO</b> no observable. Pulse otra vez para borrar.</>}</p>
          {editable && activeTrial && (
            <div className="row-tools">
              <button type="button" onClick={markEvidence}><Icon name="flag" />Marcar instante (M)</button>
              <button type="button" onClick={() => {
                const open = skill.criteria.map((x) => slotKey(x.id, activeTrial)).filter((s) => !decisions[s])
                if (open.length > 0) ask(open, `${TRIAL_NAME[activeTrial]}: los ${open.length} criterios sin decidir`)
              }}>{TRIAL_NAME[activeTrial]} no evaluable…</button>
            </div>
          )}
          {asking && <ReasonPicker key={asking.title} title={asking.title} onPick={(reason, comment) => decide(asking.slots, `NO:${reason}`, comment)} onCancel={() => setAsking(null)} />}
          <NoteField key={skill.id} value={notes[skill.id] ?? ''} disabled={!editable} onChange={(text) => store.set([{ field: 'notes', key: skill.id, value: text }])} />
          <div className="work-foot">
            <button type="button" disabled={index === 0} onClick={() => go(index - 1)}>← Anterior</button>
            {decided < total && <button type="button" onClick={() => go(skills.findIndex((s) => missingIn(s) > 0))}>Primera pendiente</button>}
            <button type="button" className={missingIn(skill) === 0 ? 'primary' : ''} disabled={index === skills.length - 1} onClick={() => go(index + 1)}>Siguiente →</button>
          </div>
        </section>
      </div>

      {blocker.state === 'blocked' && (
        <Dialog title="Hay decisiones que solo están en esta pestaña" onClose={() => blocker.reset()}>
          <p>El servidor todavía no confirmó {pendingCount} {pendingCount === 1 ? 'cambio' : 'cambios'} y este navegador no puede guardar una copia. Si sale ahora, se perderán.</p>
          <div className="actions"><button type="button" className="danger" onClick={() => blocker.proceed()}>Salir y perderlos</button><button type="button" className="primary" onClick={() => blocker.reset()}>Seguir aquí</button></div>
        </Dialog>
      )}
      {conflicts.length > 0 && (
        <Dialog title="Conflicto de versión" onClose={() => {}}>
          <p>Otra sesión cambió estas casillas después de que usted las abriera. Elija qué valor conservar; no se ha sobrescrito nada.</p>
          <DataTable><thead><tr><th>Casilla</th><th>Este equipo</th><th>Servidor</th></tr></thead>
            <tbody>{conflicts.map((k) => (
              <tr key={`${k.field}.${k.key}`}><td>{labelOf(k)}</td>
                <td><button type="button" onClick={() => store.resolve('mine', k)}>Usar {k.mine ?? 'vacío'}</button></td>
                <td><button type="button" onClick={() => store.resolve('theirs', k)}>Usar {k.theirs ?? 'vacío'}</button></td></tr>
            ))}</tbody></DataTable>
        </Dialog>
      )}
      {dialog === 'shortcuts' && (
        <Dialog title="Atajos y respaldo" onClose={() => setDialog(null)}>
          <DataTable><tbody>{SHORTCUTS.map(([k, text]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{text}</td></tr>)}</tbody></DataTable>
          <p className="hint">No actúan mientras escribe en una nota ni con una ventana abierta.</p>
          {!submitted && <label className="button">Restaurar respaldo<input type="file" accept=".json" data-testid="restore" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void action.run(async () => { store.restore(await f.text()); setDialog(null) }) }} /></label>}
          {action.error && <p role="alert">{action.error}</p>}
        </Dialog>
      )}
      {dialog === 'incident' && (
        <ReasonDialog title="Informar una incidencia" description="Describa el problema del video o de los tiempos. Lo verá su administrador; no cambia sus decisiones." confirm="Enviar incidencia" maxLength={1000} busy={action.busy} error={action.error} onClose={() => { action.clear(); setDialog(null) }} onConfirm={(text) => void action.run(() => reportIncident(assignment.assignment_id, text)).then((ok) => ok && setDialog(null))} />
      )}
      {dialog === 'summary' && (
        <Dialog wide title={`Resumen de ${c.video_id}`} onClose={() => { action.clear(); setDialog(null) }}>
          <EvaluationSummary value={c} decisions={decisions} showScores={submitted} onOpen={(id: SkillId) => { go(skills.findIndex((s) => s.id === id)); setDialog(null) }} />
          {unobserved.length > 0 && (
            <details open={!submitted}><summary>{unobserved.length} {unobserved.length === 1 ? 'casilla no observable' : 'casillas no observables'}</summary>
              <ul>{unobserved.map((slot) => { const m = parseSlotKey(slot)!; const at = skills.findIndex((s) => m.criterionId.startsWith(`${s.id}__`)); const n = skills[at].criteria.findIndex((x) => x.id === m.criterionId)
                return <li key={slot}><button type="button" className="link" onClick={() => { go(at); setTrial(m.trial); setRow(n); setDialog(null) }}>{skills[at].name_es}, criterio {n + 1}, {TRIAL_NAME[m.trial].toLowerCase()}</button>: {REASON_LABEL[decisions[slot]!.slice(3) as NotObservableReason]}{notes[slot] ? ` (${notes[slot]})` : ''}</li> })}</ul></details>
          )}
          {submitted ? (
            <>
              <p className="hint">Puntajes brutos, sin conversión normativa. Un dato faltante nunca se cuenta como 0.</p>
              <div className="actions">
                <button type="button" onClick={() => download(`${base}_criterios.csv`, toCsv(criterionRows(records, context())), 'text/csv')}>CSV por criterio</button>
                <button type="button" onClick={() => download(`${base}_habilidades.csv`, toCsv(skillRows(records, context())), 'text/csv')}>CSV por habilidad</button>
                <button type="button" onClick={() => download(`${base}.json`, toJson(records, context()), 'application/json')}>JSON completo</button>
              </div>
            </>
          ) : (
            <>
              <p>{decided < total ? `Faltan ${total - decided} decisiones.` : 'Todas las decisiones están registradas.'} Los puntajes se muestran después de enviar, para no influir en sus decisiones.</p>
              {uncommented.length > 0 && <p role="alert">Falta explicar {uncommented.length} {uncommented.length === 1 ? 'casilla marcada' : 'casillas marcadas'} como «Otro motivo».</p>}
              {action.error && <p role="alert">{action.error}</p>}
              <div className="actions">
                <span className="hint">Una vez enviada no podrá modificarla, salvo que un administrador la reabra.</span>
                <button type="button" className="primary" disabled={!editable || decided < total || uncommented.length > 0 || action.busy} onClick={() => void submit()}>{action.busy ? 'Enviando…' : 'Enviar evaluación'}</button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}

function ReasonPicker({ title, onPick, onCancel }: { title: string; onPick: (reason: NotObservableReason, comment?: string) => void; onCancel: () => void }) {
  const [other, setOther] = useState(false)
  const [comment, setComment] = useState('')
  return (
    <div className="reason" role="group" aria-label="Motivo de no observable">
      <strong>¿Por qué no se observa? {title}</strong>
      <div className="actions left">
        {NOT_OBSERVABLE_REASONS.map((r, i) => r === 'other'
          ? <button key={r} type="button" aria-pressed={other} onClick={() => setOther(true)}>Otro motivo…</button>
          : <button key={r} type="button" onClick={() => onPick(r)}><kbd>{i + 1}</kbd> {REASON_LABEL[r]}</button>)}
        <button type="button" onClick={onCancel}>Cancelar</button>
      </div>
      {other && (
        <form onSubmit={(e) => { e.preventDefault(); if (comment.trim()) onPick('other', comment.trim()) }}>
          <label className="field">Explique el motivo<input autoFocus required maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
          <button className="primary" disabled={!comment.trim()}>Guardar motivo</button>
        </form>
      )}
    </div>
  )
}

function NoteField({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (text: string) => void }) {
  return (
    <label className="field note">Observaciones de la habilidad
      <textarea rows={2} maxLength={1200} disabled={disabled} value={value} placeholder="Sin nombres ni datos que identifiquen al participante" onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
