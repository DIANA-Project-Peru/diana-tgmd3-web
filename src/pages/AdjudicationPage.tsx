import { useCallback, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getCatalog, parseSlotKey, skillById } from '../domain/tgmd3/catalog.ts'
import { aspectOf, lateralityOf } from '../domain/tgmd3/laterality.ts'
import { NOT_OBSERVABLE_REASONS, type Decision, type NotObservableReason, type SlotKey } from '../domain/tgmd3/types.ts'
import type { Adjudication, Case, Evaluation } from '../domain/model.ts'
import { adjudicationErrors, agreedDecisions, compareDecisions, materialRequired } from '../domain/comparison/compare.ts'
import { adjudicationStatus, expectedSources, REASON_NOT_CURRENT, type NotCurrentReason } from '../domain/results/currency.ts'
import { checkDuration } from '../domain/segmentation/index.ts'
import { finalizeAdjudication, getAdjudication, openAdjudication, saveAdjudication } from '../services/adjudications.ts'
import { getCase } from '../services/cases.ts'
import { getEvaluation, listCaseSubmitted } from '../services/evaluations.ts'
import { listCampaignAssignments } from '../services/assignments.ts'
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

const letter = (i: number) => String.fromCharCode(65 + i)
const show = (v: Decision | null) => (v === null ? '—' : v.startsWith('NO:') ? `NO · ${REASON_LABEL[v.slice(3) as NotObservableReason]}` : v)

export function AdjudicationPage() {
  const { id = '', caseId = '' } = useParams()
  const [params] = useSearchParams()
  const record = params.get('registro')
  const profile = useProfile()
  const state = useAsync(useCallback(async () => {
    const [value, all] = await Promise.all([getCase(caseId), listCampaignAssignments(id)])
    if (!value) throw new Error('El caso no existe.')
    if (record) {
      // Consulta: muestra las fuentes que se usaron entonces, no las actuales.
      const adjudication = await getAdjudication(record)
      if (!adjudication || adjudication.case_id !== caseId) throw new Error('La adjudicación no existe.')
      const evaluations = (await Promise.all(adjudication.based_on.map(getEvaluation))).filter((e): e is Evaluation => e !== null)
      return { value, evaluations, adjudication, historical: adjudicationStatus(adjudication, value, all), readOnly: true }
    }
    if (profile.role !== 'adjudicator') throw new Error('Solo un adjudicador puede abrir una adjudicación.')
    const expected = expectedSources(value, all)
    if (value.status !== 'active') throw new Error('Este caso fue sustituido por una versión nueva.')
    if (!expected.complete || expected.ids.length < 2) throw new Error('Todavía faltan evaluaciones por enviar en este caso.')
    if (expected.ids.length > 3) throw new Error('La adjudicación admite hasta tres evaluadores vigentes por caso.')
    const submitted = await listCaseSubmitted(caseId)
    const evaluations = expected.ids.flatMap((x) => submitted.filter((e) => e.evaluation_id === x))
    if (evaluations.length !== expected.ids.length) throw new Error('Las evaluaciones cambiaron mientras se cargaban. Vuelva a intentarlo.')
    const comparison = compareDecisions(value.required_slots, evaluations.map((e) => e.decisions))
    const adjudication = await openAdjudication(profile, value, evaluations, agreedDecisions(comparison))
    return { value, evaluations, adjudication, historical: null, readOnly: false }
  }, [id, caseId, record, profile]))
  return <main className="evaluation"><Async state={state}>{(data) => <Desk key={data.adjudication.adjudication_id} {...data} />}</Async></main>
}

interface DeskProps { value: Case; evaluations: Evaluation[]; adjudication: Adjudication; historical: NotCurrentReason | null; readOnly: boolean }

function Desk({ value: c, evaluations, adjudication, historical, readOnly }: DeskProps) {
  const profile = useProfile()
  const { recheck } = useLocalFiles()
  const verification = useVerification(c)!
  const player = useRef<PlayerHandle>(null)
  const action = useAction()
  const [saved, setSaved] = useState(adjudication)
  const [draft, setDraft] = useState(adjudication)
  const [everything, setEverything] = useState(false)
  const [wide, setWide] = useState(false)
  /** null hasta que el video carga; '' si cubre todos los segmentos. */
  const [timing, setTiming] = useState<{ file: File; problem: string } | null>(null)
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
  const mine = !readOnly && !final && draft.adjudicator_uid === profile.uid
  const item = verification.state === 'verified' ? verification.item : null
  // Material disponible: identidad comprobada, video legible y segmentos dentro de su duración.
  const ready = item !== null && timing?.file === item.video && timing.problem === '' && segment !== undefined
  const needsVideo = materialRequired(comparison, draft.final_decisions)
  const editable = mine && ready
  const complete = errors.undecided.length + errors.unjustified.length === 0
  const canClose = mine && complete && (ready || !needsVideo)
  const dirty = draft !== saved
  const label = (key: SlotKey) => { const p = parseSlotKey(key)!; const [skillId, n] = p.criterionId.split('__c'); return { skill: skillById(skillId as typeof skill.id).name_es, place: `Criterio ${n} · intento ${p.trial === 't1' ? 1 : 2}` } }
  const pending = (key: SlotKey) => errors.undecided.includes(key) || errors.unjustified.includes(key)
  const open = discrepant.filter((x) => pending(x.slot)).length
  const confirmMaterial = async () => { if (item && !(await recheck(item))) throw new Error('El video o el CSV cambiaron durante la sesión. Vuelva a abrir la carpeta y verifique el material.') }
  const save = async () => { const seq = await saveAdjudication(draft); const next = { ...draft, seq }; setDraft(next); setSaved(next); return next }
  const close = async () => {
    if (needsVideo) await confirmMaterial()
    const latest = dirty ? await save() : draft
    const material = { state: needsVideo ? 'verified' as const : 'not_required' as const, video_sha256: c.video_sha256, csv_sha256: c.csv_sha256 }
    await finalizeAdjudication(profile, latest, material)
    const done: Adjudication = { ...latest, material, status: 'final', seq: latest.seq + 1 }
    setDraft(done)
    setSaved(done)
  }
  const decide = (v: Decision) => setDraft({ ...draft, final_decisions: { ...draft.final_decisions, [slot]: v } })
  const nextOpen = errors.undecided.find((s) => s !== slot) ?? errors.unjustified.find((s) => s !== slot)
  const aspect = aspectOf(criterion.id)

  return (
    <>
      <div className="work-top">
        <Link className="button" to={`/campanas/${c.campaign_id}?ver=adjudicacion`} onClick={(e) => { if (dirty && !window.confirm('Hay cambios sin guardar. ¿Salir?')) e.preventDefault() }}>← Adjudicación</Link><strong>{c.video_id}</strong>
        <span>{discrepant.length} {discrepant.length === 1 ? 'discrepancia' : 'discrepancias'} de {comparison.length} casillas</span>
        <span role="status" className={`save ${dirty ? 'pending' : 'saved'}`}>{final ? 'Adjudicación cerrada' : dirty ? 'Sin guardar' : 'Guardado'}</span>
        <span data-testid="material" className={`save ${ready ? 'saved' : 'pending'}`}>{ready ? 'Material audiovisual verificado.' : verification.state === 'verifying' ? 'Verificando integridad del video…' : needsVideo ? 'Falta verificar el video' : 'Video no necesario'}</span>
        <span className="spacer" />
        {mine && <button type="button" disabled={!dirty || action.busy} onClick={() => void action.run(save)}>Guardar</button>}
        {mine && <button type="button" className="primary" disabled={action.busy || !canClose} onClick={() => { if (window.confirm('Al cerrar la adjudicación ya no podrá modificarse. ¿Continuar?')) void action.run(close) }}>Cerrar adjudicación</button>}
      </div>
      {action.error && <p className="banner bad" role="alert">{action.error}</p>}
      {historical && <p className="banner">Registro histórico, solo consulta. {REASON_NOT_CURRENT[historical]}.</p>}
      {!final && !readOnly && !mine && <p className="banner">Esta adjudicación la lleva {draft.adjudicator_code}. Aquí es de solo lectura.</p>}
      {timing?.problem && item && <p className="banner bad" role="alert">{timing.problem}</p>}
      {mine && needsVideo && !ready && <p className="banner">Para resolver discrepancias debe tener el video del caso, verificado, en este equipo.</p>}
      {mine && !needsVideo && <p className="banner">Los evaluadores coinciden en todo: puede cerrar sin abrir el video. Para cambiar un acuerdo sí deberá verificarlo.</p>}
      <div className={`workspace ${wide ? 'wide' : 'listed'}`}>
        <section className="work-nav" aria-label="Casillas por resolver">
          <div className="nav-head"><h3>{everything ? 'Todas las casillas' : 'Discrepancias'}</h3><span className="hint">{discrepant.length - open} de {discrepant.length}</span></div>
          <progress className="full" max={Math.max(1, discrepant.length)} value={discrepant.length - open} aria-label="Discrepancias resueltas" />
          <p className="hint">Por decidir: {errors.undecided.length} · Por justificar: {errors.unjustified.length}</p>
          <label className="check hint"><input type="checkbox" checked={everything} onChange={(e) => setEverything(e.target.checked)} /> Mostrar también los acuerdos</label>
          <div className="slot-list">
            {rows.length === 0 && <p className="muted">No hay discrepancias: los evaluadores coinciden en todas las casillas.</p>}
            {rows.map((x) => { const l = label(x.slot); return <button key={x.slot} type="button" aria-current={x.slot === slot ? 'step' : undefined} className={pending(x.slot) ? 'todo' : 'done'} onClick={() => setSlot(x.slot)}><span>{l.skill}<small>{l.place}</small></span><b>{draft.final_decisions[x.slot] ? show(draft.final_decisions[x.slot]!) : 'Por decidir'}</b></button> })}
          </div>
        </section>
        <div className="work-center">
          <div className="work-title"><h2>{skill.name_es} · intento {trial === 't1' ? 1 : 2}</h2></div>
          {item && segment ? (
            <SegmentPlayer
              ref={player} file={item.video} fps={c.fps} segment={{ ...segment, label: `${skill.name_es} · Intento ${trial === 't1' ? 1 : 2}` }}
              onDuration={(seconds) => setTiming({ file: item.video, problem: checkDuration(c.segments, seconds)[0]?.message ?? '' })}
              onFailure={() => { setTiming({ file: item.video, problem: 'El video no se puede reproducir; no es posible adjudicar con él.' }); void recheck(item) }}
              wide={wide} onWide={() => setWide(!wide)}
              marks={evaluations.flatMap((e, i) => (e.evidence[slot] === undefined ? [] : [{ time: e.evidence[slot]!, text: letter(i), label: `Evaluador ${letter(i)}`, active: true }]))}
            />
          ) : <VerificationNotice value={verification} />}
        </div>
        <section className="work-side" aria-label="Decisión de adjudicación">
          <header className="work-head"><h3>Criterio {criterion.number}</h3><button type="button" disabled={!nextOpen} onClick={() => setSlot(nextOpen!)}>Siguiente por resolver →</button></header>
          <p>{criterion.es_text}</p>
          <LateralityBadge laterality={lateralityOf(c)} aspects={aspect ? [aspect] : []} />
          <div className="versus">{evaluations.map((e, i) => {
            const notes = [e.notes[slot], e.notes[skill.id]].filter(Boolean).join(' · ')
            return (
              <div key={e.evaluation_id}><span>Evaluador {letter(i)}</span><strong className={current.values[i]?.startsWith('NO:') ? 'text' : ''}>{show(current.values[i])}</strong>
                {e.evidence[slot] !== undefined && <button type="button" className="link" disabled={!ready} onClick={() => player.current?.seek(e.evidence[slot]!)}>Ver instante {(e.evidence[slot]! - (segment?.start ?? 0)).toFixed(2).replace('.', ',')} s</button>}
                <p>{notes || 'Sin notas'}</p></div>
            )
          })}</div>
          <h3>Decisión final</h3>
          <div className="choice large" role="group" aria-label="Decisión final">
            {(['1', '0'] as const).map((v) => <button key={v} type="button" className={`d${v}`} aria-pressed={draft.final_decisions[slot] === v} disabled={!editable} onClick={() => decide(v)}>{v === '1' ? '1 · Cumple' : '0 · No cumple'}</button>)}
            <select aria-label="No observable" disabled={!editable} value={draft.final_decisions[slot]?.startsWith('NO:') ? draft.final_decisions[slot] : ''} onChange={(e) => decide(e.target.value as Decision)}><option value="" disabled>No observable…</option>{NOT_OBSERVABLE_REASONS.map((r) => <option key={r} value={`NO:${r}`}>{REASON_LABEL[r]}</option>)}</select>
          </div>
          <label className="field">Justificación {current.discrepant ? '(obligatoria)' : '(si cambia el acuerdo)'}
            <textarea maxLength={600} disabled={!editable} value={draft.justifications[slot] ?? ''} onChange={(e) => { const justifications: Adjudication['justifications'] = { ...draft.justifications, [slot]: e.target.value }; if (!e.target.value) delete justifications[slot]; setDraft({ ...draft, justifications }) }} />
          </label>
          <details><summary>Qué observar en este criterio</summary><GuidePanel criterion={criterion} /></details>
          {final && <EvaluationSummary value={c} decisions={draft.final_decisions} showScores />}
          <p className="hint">Las evaluaciones originales no se modifican. La verificación confirma que el archivo es el del caso; no puede confirmar que se haya visto.</p>
        </section>
      </div>
    </>
  )
}
