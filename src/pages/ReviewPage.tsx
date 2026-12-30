import { useCallback, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getCatalog, parseSlotKey, skillById } from '../domain/tgmd3/catalog.ts'
import { aspectOf, lateralityOf } from '../domain/tgmd3/laterality.ts'
import { NOT_OBSERVABLE_REASONS, type Decision, type NotObservableReason, type SlotKey } from '../domain/tgmd3/types.ts'
import { REVIEW_OUTCOME_LABEL, type Case, type Evaluation, type Review, type ReviewOutcome } from '../domain/model.ts'
import { expectedSources, REASON_NOT_CURRENT, reviewedDecisions, reviewStatus, type NotCurrentReason } from '../domain/results/currency.ts'
import { checkDuration } from '../domain/segmentation/index.ts'
import { listCampaignAssignments } from '../services/assignments.ts'
import { getCase } from '../services/cases.ts'
import { getEvaluation, listCaseSubmitted } from '../services/evaluations.ts'
import { finalizeReview, getReview, openReview, saveReview } from '../services/reviews.ts'
import { listRosters } from '../services/rosters.ts'
import { useLocalFiles, useVerification } from '../state/localFiles.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { EvaluationSummary } from '../ui/EvaluationSummary.tsx'
import { GuidePanel } from '../ui/GuidePanel.tsx'
import { LateralityBadge } from '../ui/LateralityBadge.tsx'
import { SegmentPlayer, type PlayerHandle } from '../ui/SegmentPlayer.tsx'
import { VerificationNotice } from '../ui/VerificationNotice.tsx'
import { REASON_LABEL } from '../ui/format.ts'

const show = (v: Decision | null | undefined) => (!v ? '—' : v.startsWith('NO:') ? `NO · ${REASON_LABEL[v.slice(3) as NotObservableReason]}` : v)

/** Revisión de una evaluación prevista para una sola persona. */
export function ReviewPage() {
  const { id = '', caseId = '' } = useParams()
  const [params] = useSearchParams()
  const record = params.get('registro')
  const profile = useProfile()
  const state = useAsync(useCallback(async () => {
    const [value, all, rosters] = await Promise.all([getCase(caseId), listCampaignAssignments(id), listRosters(id)])
    if (!value) throw new Error('El caso no existe.')
    const planned = rosters.find((r) => r.case_id === caseId)?.planned
    if (record) {
      const review = await getReview(record)
      if (!review || review.case_id !== caseId) throw new Error('La revisión no existe.')
      const evaluation = await getEvaluation(review.evaluation_id)
      if (!evaluation) throw new Error('No se encontró la evaluación revisada.')
      return { value, evaluation, review, historical: reviewStatus(review, value, all, planned), readOnly: true }
    }
    if (profile.role !== 'adjudicator') throw new Error('Solo un revisor puede abrir una revisión.')
    if (value.status !== 'active') throw new Error('Este caso fue sustituido por una versión nueva.')
    if (planned !== 1) throw new Error('Este caso no está previsto como evaluación individual. Si debe compararse, espere a las demás evaluaciones.')
    const expected = expectedSources(value, all)
    if (!expected.complete || expected.ids.length !== 1) throw new Error('La evaluación todavía no se ha enviado.')
    const evaluation = (await listCaseSubmitted(caseId)).find((e) => e.evaluation_id === expected.ids[0])
    if (!evaluation) throw new Error('La evaluación cambió mientras se cargaba. Vuelva a intentarlo.')
    const review = await openReview(profile, value, evaluation)
    return { value, evaluation, review, historical: null, readOnly: false }
  }, [id, caseId, record, profile]))
  return <main className="evaluation"><Async state={state}>{(data) => <Desk key={data.review.review_id} {...data} />}</Async></main>
}

function Desk({ value: c, evaluation: e, review, historical, readOnly }: { value: Case; evaluation: Evaluation; review: Review; historical: NotCurrentReason | null; readOnly: boolean }) {
  const profile = useProfile()
  const { recheck } = useLocalFiles()
  const verification = useVerification(c)!
  const player = useRef<PlayerHandle>(null)
  const action = useAction()
  const [saved, setSaved] = useState(review)
  const [draft, setDraft] = useState(review)
  const [onlyChanged, setOnlyChanged] = useState(false)
  const [wide, setWide] = useState(false)
  const [timing, setTiming] = useState<{ file: File; problem: string } | null>(null)
  const [slot, setSlot] = useState<SlotKey>(c.required_slots[0])
  const { criterionId, trial } = parseSlotKey(slot)!
  const skill = getCatalog(c.catalog_version).skills.find((s) => s.criteria.some((x) => x.id === criterionId))!
  const criterion = skill.criteria.find((x) => x.id === criterionId)!
  const segment = c.segments.find((s) => s.id === c.selection[skill.id][trial])
  const final = draft.status === 'final'
  const mine = !readOnly && !final && draft.reviewer_uid === profile.uid
  const item = verification.state === 'verified' ? verification.item : null
  const ready = item !== null && timing?.file === item.video && timing.problem === '' && segment !== undefined
  const changed = Object.keys(draft.revised_decisions) as SlotKey[]
  const unjustified = changed.filter((k) => !draft.justifications[k]?.trim())
  const outcome: ReviewOutcome | null = changed.length > 0 ? 'revised' : draft.outcome === 'revised' ? null : draft.outcome
  const canClose = mine && outcome !== null && unjustified.length === 0 && (outcome !== 'changes_requested' || draft.comments.trim() !== '') && (outcome !== 'revised' || ready)
  const dirty = draft !== saved
  const editable = mine && ready
  const label = (key: SlotKey) => { const p = parseSlotKey(key)!; const [skillId, n] = p.criterionId.split('__c'); return { skill: skillById(skillId as typeof skill.id).name_es, place: `Criterio ${n} · intento ${p.trial === 't1' ? 1 : 2}` } }
  const rows = onlyChanged ? changed : c.required_slots
  const save = async () => { const next = { ...draft, outcome }; const seq = await saveReview(next); const done = { ...next, seq }; setDraft(done); setSaved(done); return done }
  const close = async () => {
    if (outcome === 'revised' && item && !(await recheck(item))) throw new Error('El video o el CSV cambiaron durante la sesión. Vuelva a abrir la carpeta.')
    const latest = dirty || draft.outcome !== outcome ? await save() : draft
    const material = ready ? { state: 'verified' as const, video_sha256: c.video_sha256, csv_sha256: c.csv_sha256 } : null
    await finalizeReview(profile, { ...latest, outcome }, material)
    const done: Review = { ...latest, outcome, material, status: 'final', seq: latest.seq + 1 }
    setDraft(done); setSaved(done)
  }
  const revise = (v: Decision | null) => {
    const revised = { ...draft.revised_decisions }
    const justifications = { ...draft.justifications }
    if (v === null || v === e.decisions[slot]) { delete revised[slot]; delete justifications[slot] } else revised[slot] = v
    setDraft({ ...draft, revised_decisions: revised, justifications })
  }
  const result = reviewedDecisions(e, draft)
  const aspect = aspectOf(criterion.id)

  return (
    <>
      <div className="work-top">
        <Link className="button" to={`/estudios/${c.campaign_id}?ver=adjudicacion`} onClick={(ev) => { if (dirty && !window.confirm('Hay cambios sin guardar. ¿Salir?')) ev.preventDefault() }}>← Revisiones</Link><strong>{c.video_id}</strong>
        <span className="badge info">Revisión individual</span>
        <span>{changed.length} {changed.length === 1 ? 'decisión revisada' : 'decisiones revisadas'} de {c.required_slots.length}</span>
        <span role="status" className={`save ${dirty ? 'pending' : 'saved'}`}>{final ? `Revisión cerrada · ${REVIEW_OUTCOME_LABEL[draft.outcome!]}` : dirty ? 'Sin guardar' : 'Guardado'}</span>
        <span data-testid="material" className={`save ${ready ? 'saved' : 'pending'}`}>{ready ? 'Material audiovisual verificado.' : verification.state === 'verifying' ? 'Verificando integridad del video…' : 'Falta verificar el video'}</span>
        <span className="spacer" />
        {mine && <button type="button" disabled={!dirty || action.busy} onClick={() => void action.run(save)}>Guardar</button>}
        {mine && <button type="button" className="primary" disabled={action.busy || !canClose} onClick={() => { if (window.confirm('Al cerrar la revisión ya no podrá modificarse. La evaluación original no cambia. ¿Continuar?')) void action.run(close) }}>Cerrar revisión</button>}
      </div>
      {action.error && <p className="banner bad" role="alert">{action.error}</p>}
      <p className="banner">Hay una sola evaluación prevista para este participante: esto es una revisión individual, no una concordancia entre evaluadores. La evaluación original se conserva sin cambios.</p>
      {historical && <p className="banner">Registro histórico, solo consulta. {REASON_NOT_CURRENT[historical]}.</p>}
      {!final && !readOnly && !mine && <p className="banner">Esta revisión la lleva {draft.reviewer_code}. Aquí es de solo lectura.</p>}
      {timing?.problem && item && <p className="banner bad" role="alert">{timing.problem}</p>}
      <div className={`workspace ${wide ? 'wide' : 'listed'}`}>
        <section className="work-nav" aria-label="Casillas de la evaluación">
          <div className="nav-head"><h3>{onlyChanged ? 'Revisadas' : 'Todas las casillas'}</h3><span className="hint">{changed.length} {changed.length === 1 ? 'cambio' : 'cambios'}</span></div>
          <label className="check hint"><input type="checkbox" checked={onlyChanged} onChange={(ev) => setOnlyChanged(ev.target.checked)} /> Mostrar solo las revisadas</label>
          <div className="slot-list">
            {rows.length === 0 && <p className="muted">No ha revisado ninguna decisión.</p>}
            {rows.map((k) => { const l = label(k); const r = draft.revised_decisions[k]; return <button key={k} type="button" aria-current={k === slot ? 'step' : undefined} className={r && !draft.justifications[k]?.trim() ? 'todo' : 'done'} onClick={() => setSlot(k)}><span>{l.skill}<small>{l.place}</small></span><b>{r ? `${show(e.decisions[k])} → ${show(r)}` : show(e.decisions[k])}</b></button> })}
          </div>
        </section>
        <div className="work-center">
          <div className="work-title"><h2>{skill.name_es} · intento {trial === 't1' ? 1 : 2}</h2></div>
          {item && segment ? (
            <SegmentPlayer ref={player} file={item.video} fps={c.fps} segment={{ ...segment, label: `${skill.name_es} · Intento ${trial === 't1' ? 1 : 2}` }}
              onDuration={(seconds) => setTiming({ file: item.video, problem: checkDuration(c.segments, seconds)[0]?.message ?? '' })}
              onFailure={() => { setTiming({ file: item.video, problem: 'El video no se puede reproducir; no es posible revisar con él.' }); void recheck(item) }}
              wide={wide} onWide={() => setWide(!wide)}
              marks={e.evidence[slot] === undefined ? [] : [{ time: e.evidence[slot]!, text: 'E', label: 'Instante de la evaluación', active: true }]} />
          ) : <VerificationNotice value={verification} />}
        </div>
        <section className="work-side" aria-label="Revisión">
          <header className="work-head"><h3>Criterio {criterion.number}</h3></header>
          <p>{criterion.es_text}</p>
          <LateralityBadge laterality={lateralityOf(c)} aspects={aspect ? [aspect] : []} />
          <div className="versus"><div><span>Evaluación original</span><strong className={e.decisions[slot]?.startsWith('NO:') ? 'text' : ''}>{show(e.decisions[slot])}</strong>
            {e.evidence[slot] !== undefined && <button type="button" className="link" disabled={!ready} onClick={() => player.current?.seek(e.evidence[slot]!)}>Ver instante {(e.evidence[slot]! - (segment?.start ?? 0)).toFixed(2).replace('.', ',')} s</button>}
            <p>{[e.notes[slot], e.notes[skill.id]].filter(Boolean).join(' · ') || 'Sin notas'}</p></div></div>
          <h3>Decisión revisada</h3>
          <div className="choice large" role="group" aria-label="Decisión revisada">
            {(['1', '0'] as const).map((v) => <button key={v} type="button" className={`d${v}`} aria-pressed={result[slot] === v} disabled={!editable} onClick={() => revise(v)}>{v === '1' ? '1 · Cumple' : '0 · No cumple'}</button>)}
            <select aria-label="No observable" disabled={!editable} value={result[slot]?.startsWith('NO:') ? result[slot] : ''} onChange={(ev) => revise(ev.target.value as Decision)}><option value="" disabled>No observable…</option>{NOT_OBSERVABLE_REASONS.map((r) => <option key={r} value={`NO:${r}`}>{REASON_LABEL[r]}</option>)}</select>
          </div>
          {draft.revised_decisions[slot] && <>
            <button type="button" className="link" disabled={!editable} onClick={() => revise(null)}>Mantener la decisión original</button>
            <label className="field">Justificación (obligatoria)<textarea maxLength={600} disabled={!mine} value={draft.justifications[slot] ?? ''} onChange={(ev) => setDraft({ ...draft, justifications: { ...draft.justifications, [slot]: ev.target.value } })} /></label>
          </>}
          <fieldset className="outcome" disabled={!mine}>
            <legend>Resultado de la revisión</legend>
            {changed.length > 0 ? <p className="hint">Con {changed.length} {changed.length === 1 ? 'decisión cambiada' : 'decisiones cambiadas'}, el resultado es «{REVIEW_OUTCOME_LABEL.revised}».{unjustified.length > 0 && ` Faltan ${unjustified.length} justificaciones.`}</p> : <>
              <label className="check"><input type="radio" name="outcome" checked={draft.outcome === 'approved'} onChange={() => setDraft({ ...draft, outcome: 'approved' })} /> Aprobar la evaluación sin cambios</label>
              <label className="check"><input type="radio" name="outcome" checked={draft.outcome === 'changes_requested'} onChange={() => setDraft({ ...draft, outcome: 'changes_requested' })} /> Solicitar correcciones al evaluador</label>
            </>}
            <label className="field">Observaciones {outcome === 'changes_requested' ? '(obligatorias: el administrador las usará al reabrir)' : '(opcional)'}<textarea maxLength={2000} value={draft.comments} onChange={(ev) => setDraft({ ...draft, comments: ev.target.value })} /></label>
            {outcome === 'revised' && !ready && <p className="hint tone bad">Para cerrar con decisiones revisadas debe tener el video del caso verificado en este equipo.</p>}
          </fieldset>
          <details><summary>Qué observar en este criterio</summary><GuidePanel criterion={criterion} /></details>
          {final && <EvaluationSummary value={c} decisions={result} showScores />}
          <p className="hint">No escriba nombres ni datos que identifiquen al participante.</p>
        </section>
      </div>
    </>
  )
}
