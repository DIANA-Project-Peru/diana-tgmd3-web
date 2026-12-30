import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Assignment, Case, Evaluation } from '../domain/model.ts'
import { evaluationIdFor } from '../domain/model.ts'
import { getAssignment } from '../services/assignments.ts'
import { confirmSelection, getCase } from '../services/cases.ts'
import { openEvaluation } from '../services/evaluations.ts'
import { forget, pendingKeys, recoveryKey } from '../state/recovery.ts'
import { useVerification } from '../state/localFiles.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { EvaluationView } from '../ui/EvaluationView.tsx'
import { SelectionEditor } from '../ui/SelectionEditor.tsx'
import { VerificationNotice } from '../ui/VerificationNotice.tsx'

export function EvaluatePage() {
  const { id = '' } = useParams()
  return <Loader key={id} id={id} />
}

function Loader({ id }: { id: string }) {
  const state = useAsync(useCallback(async () => {
    const assignment = await getAssignment(id)
    if (!assignment) throw new Error('La asignación no existe.')
    const value = await getCase(assignment.case_id)
    if (!value) throw new Error('El caso no existe.')
    return { assignment, value }
  }, [id]))
  if (state.data === null) return <main className="page"><Link to="/evaluaciones">← Mis evaluaciones</Link><Async state={state}>{() => null}</Async></main>
  // La clave descarta la evaluación abierta cuando cambia su revisión o su estado.
  return <Async state={state}>{({ assignment, value }) => <Prepared key={`${assignment.revision}/${assignment.status}/${value.selection_state}`} assignment={assignment} value={value} reload={state.reload} />}</Async>
}

function Prepared({ assignment, value, reload }: { assignment: Assignment; value: Case; reload: () => Promise<void> }) {
  const profile = useProfile()
  const verification = useVerification(value)
  const action = useAction()
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null)
  const verified = verification?.state === 'verified' ? verification.item : null
  const submitted = assignment.status === 'submitted'
  const usable = value.status === 'active' && assignment.status !== 'withdrawn' && value.selection_state === 'confirmed'
  const canOpen = submitted || (usable && verified !== null)
  const { run } = action

  useEffect(() => {
    if (!canOpen || evaluation) return
    let stop = false
    void run(async () => {
      const opened = await openEvaluation(profile, assignment, value)
      // Una evaluación enviada es inmutable: lo pendiente en este equipo ya no aplica.
      if (opened.status === 'submitted') forget(recoveryKey(profile.uid, opened.evaluation_id))
      if (!stop) setEvaluation(opened)
    })
    return () => { stop = true }
  }, [canOpen, evaluation, run, profile, assignment, value])

  if (evaluation) return <EvaluationView profile={profile} assignment={assignment} value={value} evaluation={evaluation} file={verified?.video ?? null} onSubmitted={() => void reload()} />

  const recovered = pendingKeys(profile.uid).includes(recoveryKey(profile.uid, evaluationIdFor(value.case_id, profile.uid, assignment.revision)))
  const chooses = value.selection_state === 'pending' && value.selection_delegate === profile.uid
  return (
    <main className={chooses && verified ? 'evaluation' : 'page'}>
      <div className="work-top"><Link className="button" to="/evaluaciones">← Mis evaluaciones</Link><strong>{value.video_id}</strong>{chooses && verified && <span>Elija los intentos antes de evaluar</span>}</div>
      {value.status === 'superseded' ? (
        <div className="notice bad" role="alert"><strong>Este caso fue sustituido por una versión nueva</strong><p>Sus respuestas anteriores se conservan, pero no se mezclan con la versión nueva. Vuelva a «Mis evaluaciones» y abra la asignación vigente.</p></div>
      ) : assignment.status === 'withdrawn' ? (
        <div className="notice"><strong>Un administrador retiró esta asignación</strong></div>
      ) : value.selection_state === 'pending' && !chooses ? (
        <div className="notice"><strong>Faltan los intentos de referencia</strong><p>Hay habilidades con más o menos de dos repeticiones. Un administrador debe confirmar cuáles se puntúan, para que todos los evaluadores observen los mismos intentos.</p><button type="button" onClick={() => void reload()}>Volver a comprobar</button></div>
      ) : !verified ? (
        <>{recovered && <div className="notice"><strong>Hay decisiones sin sincronizar en este equipo</strong><p>Se enviarán al abrir la evaluación.</p></div>}<VerificationNotice value={verification!} /></>
      ) : chooses ? (
        <SelectionEditor value={value} file={verified.video} busy={action.busy} error={action.error} onConfirm={(selection) => void action.run(async () => { await confirmSelection(profile, value, selection, [assignment]); await reload() })} />
      ) : action.error ? (
        <div className="notice bad" role="alert"><p>{action.error}</p><button type="button" onClick={() => void reload()}>Reintentar</button></div>
      ) : <p className="muted" role="status">Abriendo la evaluación…</p>}
    </main>
  )
}
