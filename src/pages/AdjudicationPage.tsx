import { useCallback, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getCatalog, parseSlotKey, skillById } from '../domain/tgmd3/catalog.ts'
import { NOT_OBSERVABLE_REASONS, type Decision, type NotObservableReason, type SlotKey } from '../domain/tgmd3/types.ts'
import type { Adjudication, Case, Evaluation } from '../domain/model.ts'
import { adjudicationErrors, agreedDecisions, compareDecisions } from '../domain/comparison/compare.ts'
import { finalizeAdjudication, openAdjudication, saveAdjudication } from '../services/adjudications.ts'
import { getCase } from '../services/cases.ts'
import { listCaseSubmitted } from '../services/evaluations.ts'
import { listCampaignAssignments } from '../services/assignments.ts'
import { useVerification } from '../state/localFiles.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { EvaluationSummary } from '../ui/EvaluationSummary.tsx'
import { GuidePanel } from '../ui/GuidePanel.tsx'
import { SegmentPlayer, type PlayerHandle } from '../ui/SegmentPlayer.tsx'
import { VerificationNotice } from '../ui/VerificationNotice.tsx'
import { REASON_LABEL } from '../ui/format.ts'

const show = (v: Decision | null) => (v === null ? '—' : v.startsWith('NO:') ? `NO · ${REASON_LABEL[v.slice(3) as NotObservableReason]}` : v)

export function AdjudicationPage() {
  const { id = '', caseId = '' } = useParams()
  const profile = useProfile()
  const state = useAsync(useCallback(async () => {
    const [value, submitted, all] = await Promise.all([getCase(caseId), listCaseSubmitted(caseId), listCampaignAssignments(id)])
    if (!value) throw new Error('El caso no existe.')
    const own = all.filter((a) => a.case_id === caseId && a.status !== 'withdrawn')
    // Solo la revisión vigente de cada evaluador.
    const evaluations = submitted.filter((e) => own.some((a) => a.rater_uid === e.rater_uid && a.revision === e.revision && a.status === 'submitted')).sort((a, b) => (a.evaluation_id < b.evaluation_id ? -1 : 1))
    if (evaluations.length < 2 || evaluations.length !== own.length) throw new Error('Todavía faltan evaluaciones por enviar en este caso.')
    const comparison = compareDecisions(value.required_slots, evaluations.map((e) => e.decisions))
    const adjudication = await openAdjudication(profile, value, evaluations, agreedDecisions(comparison))
    return { value, evaluations, adjudication }
  }, [id, caseId, profile]))
  return <Async state={state}>{(data) => <Desk key={data.adjudication.adjudication_id} {...data} />}</Async>
}

function Desk({ value: c, evaluations, adjudication }: { value: Case; evaluations: Evaluation[]; adjudication: Adjudication }) {
  const profile = useProfile()
  const verification = useVerification(c)!
  const player = useRef<PlayerHandle>(null)
  const action = useAction()
  const [saved, setSaved] = useState(adjudication)
  const [draft, setDraft] = useState(adjudication)
  const [everything, setEverything] = useState(false)
  const comparison = useMemo(() => compareDecisions(c.required_slots, evaluations.map((e) => e.decisions)), [c, evaluations])
  const errors = adjudicationErrors(comparison, draft.final_decisions, draft.justifications)
  const discrepant = comparison.filter((x) => x.discrepant)
  const rows = everything ? comparison : discrepant
  const [slot, setSlot] = useState<SlotKey>(discrepant[0]?.slot ?? c.required_slots[0])
  const { criterionId, trial } = parseSlotKey(slot)!
  const skill = getCatalog(c.catalog_version).skills.find((s) => s.criteria.some((x) => x.id === criterionId))!
  const criterion = skill.criteria.find((x) => x.id === criterionId)!
  const segment = c.segments.find((s) => s.id === c.selection[skill.id][trial])
  const current = comparison.find((x) => x.slot === slot)!
  const final = draft.status === 'final'
  const editable = !final && draft.adjudicator_uid === profile.uid
  const dirty = draft !== saved
  const label = (key: SlotKey) => { const p = parseSlotKey(key)!; const [skillId, n] = p.criterionId.split('__c'); return `${skillById(skillId as typeof skill.id).name_es} · criterio ${n} · intento ${p.trial === 't1' ? 1 : 2}` }
  const save = async () => { const seq = await saveAdjudication(draft); const next = { ...draft, seq }; setDraft(next); setSaved(next); return next }
  const decide = (v: Decision) => setDraft({ ...draft, final_decisions: { ...draft.final_decisions, [slot]: v } })
  const nextOpen = errors.undecided.find((s) => s !== slot) ?? errors.unjustified.find((s) => s !== slot)
  const videoReady = verification.state === 'verified'

  return (
    <main className="evaluation">
      <div className="work-top">
        <Link className="button" to={`/campanas/${c.campaign_id}?ver=adjudicacion`} onClick={(e) => { if (dirty && !window.confirm('Hay cambios sin guardar. ¿Salir?')) e.preventDefault() }}>← Adjudicación</Link><strong>{c.video_id}</strong>
        <span>{discrepant.length} discrepancias de {comparison.length} casillas</span>
        <span role="status" className={`save ${dirty ? 'pending' : 'saved'}`}>{final ? 'Adjudicación cerrada' : dirty ? 'Sin guardar' : 'Guardado'}</span>
        <span className="spacer" />
        {editable && <button type="button" disabled={!dirty || action.busy} onClick={() => void action.run(save)}>Guardar</button>}
        {editable && <button type="button" className="primary" disabled={action.busy || errors.undecided.length + errors.unjustified.length > 0} onClick={() => { if (window.confirm('Al cerrar la adjudicación ya no podrá modificarse. ¿Continuar?')) void action.run(async () => { const latest = dirty ? await save() : draft; await finalizeAdjudication(profile, latest); const done: Adjudication = { ...latest, status: 'final', seq: latest.seq + 1 }; setDraft(done); setSaved(done) }) }}>Cerrar adjudicación</button>}
      </div>
      {action.error && <p className="banner bad" role="alert">{action.error}</p>}
      {!final && !editable && <p className="banner">Esta adjudicación la lleva {draft.adjudicator_code}. Aquí es de solo lectura.</p>}
      <div className="workspace">
        <div className="work-left">
          {videoReady && segment ? <SegmentPlayer ref={player} file={verification.item.video} fps={c.fps} segment={{ ...segment, label: `${skill.name_es} · Intento ${trial === 't1' ? 1 : 2}` }} /> : <VerificationNotice value={verification} />}
          <div className="toolbar"><label className="check"><input type="checkbox" checked={everything} onChange={(e) => setEverything(e.target.checked)} /> Mostrar también los acuerdos</label><span className="muted">Por decidir: {errors.undecided.length} · Por justificar: {errors.unjustified.length}</span></div>
          <div className="slot-list">
            {rows.length === 0 && <p className="muted">No hay discrepancias: los evaluadores coinciden en todas las casillas.</p>}
            {rows.map((x) => <button key={x.slot} type="button" aria-current={x.slot === slot ? 'step' : undefined} className={errors.undecided.includes(x.slot) || errors.unjustified.includes(x.slot) ? 'todo' : 'done'} onClick={() => setSlot(x.slot)}><span>{label(x.slot)}</span><b>{show(draft.final_decisions[x.slot] ?? null)}</b></button>)}
          </div>
        </div>
        <section className="work-right">
          <header className="work-head"><h2>{skill.name_es} · intento {trial === 't1' ? 1 : 2}</h2></header>
          <p><b>{criterion.number}.</b> {criterion.es_text}</p>
          <table className="data"><thead><tr><th>Evaluador</th><th>Decisión</th><th>Instante</th><th>Notas</th></tr></thead>
            <tbody>{evaluations.map((e, i) => (
              <tr key={e.evaluation_id}><td>{String.fromCharCode(65 + i)}</td><td><b>{show(current.values[i])}</b></td>
                <td>{e.evidence[slot] === undefined ? '—' : <button type="button" className="link" onClick={() => player.current?.seek(e.evidence[slot]!)}>{(e.evidence[slot]! - (segment?.start ?? 0)).toFixed(2).replace('.', ',')} s</button>}</td>
                <td>{[e.notes[slot], e.notes[skill.id]].filter(Boolean).join(' · ') || '—'}</td></tr>
            ))}</tbody></table>
          <div className="choice large" role="group" aria-label="Decisión final">
            {(['1', '0'] as const).map((v) => <button key={v} type="button" className={`d${v}`} aria-pressed={draft.final_decisions[slot] === v} disabled={!editable} onClick={() => decide(v)}>{v === '1' ? '1 · Cumple' : '0 · No cumple'}</button>)}
            <select aria-label="No observable" disabled={!editable} value={draft.final_decisions[slot]?.startsWith('NO:') ? draft.final_decisions[slot] : ''} onChange={(e) => decide(e.target.value as Decision)}><option value="" disabled>No observable…</option>{NOT_OBSERVABLE_REASONS.map((r) => <option key={r} value={`NO:${r}`}>{REASON_LABEL[r]}</option>)}</select>
          </div>
          <label className="field">Justificación {current.discrepant ? '(obligatoria)' : '(si cambia el acuerdo)'}
            <textarea maxLength={600} disabled={!editable} value={draft.justifications[slot] ?? ''} onChange={(e) => { const justifications: Adjudication['justifications'] = { ...draft.justifications, [slot]: e.target.value }; if (!e.target.value) delete justifications[slot]; setDraft({ ...draft, justifications }) }} />
          </label>
          <div className="work-foot"><button type="button" disabled={!nextOpen} onClick={() => setSlot(nextOpen!)}>Siguiente por resolver</button></div>
          <GuidePanel criterion={criterion} />
          {final && <EvaluationSummary value={c} decisions={draft.final_decisions} showScores />}
          <p className="hint">Las evaluaciones originales no se modifican.</p>
        </section>
      </div>
    </main>
  )
}
