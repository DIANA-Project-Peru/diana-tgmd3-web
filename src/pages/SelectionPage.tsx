import { useCallback } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { Assignment, Case } from '../domain/model.ts'
import { listCampaignAssignments } from '../services/assignments.ts'
import { decisionsNeeded } from '../domain/cases/selection.ts'
import { confirmSelection, getCase, listCases } from '../services/cases.ts'
import { useVerification } from '../state/localFiles.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { SelectionEditor } from '../ui/SelectionEditor.tsx'
import { VerificationNotice } from '../ui/VerificationNotice.tsx'

export function SelectionPage() {
  const { id = '', caseId = '' } = useParams()
  const state = useAsync(useCallback(async () => {
    const [value, all, cases] = await Promise.all([getCase(caseId), listCampaignAssignments(id), listCases(id)])
    if (!value) throw new Error('El caso no existe.')
    const queue = cases.filter((x) => x.status === 'active' && x.selection_state === 'pending')
    const total = cases.filter((x) => x.status === 'active' && decisionsNeeded(x.segments, x.catalog_version).length > 0).length
    // El siguiente en orden, o el primero de los que quedan.
    const others = queue.filter((x) => x.case_id !== caseId)
    const next = others.find((x) => x.video_id.localeCompare(value.video_id, 'es', { numeric: true }) > 0) ?? others[0]
    return { value, assignments: all.filter((a) => a.case_id === caseId), next: next?.case_id ?? null, left: queue.length, total }
  }, [id, caseId]))
  if (state.data === null) return <main className="page"><Async state={state}>{() => null}</Async></main>
  return <Async state={state}>{(data) => <Editor key={data.value.case_id} {...data} />}</Async>
}

function Editor({ value, assignments, next, left, total }: { value: Case; assignments: Assignment[]; next: string | null; left: number; total: number }) {
  const profile = useProfile()
  const navigate = useNavigate()
  const verification = useVerification(value)!
  const action = useAction()
  const back = `/estudios/${value.campaign_id}?ver=preparacion`
  const verified = verification.state === 'verified' ? verification.item : null
  return (
    <main className={verified && !value.started ? 'evaluation' : 'page'}>
      <div className="work-top"><Link className="button" to={back}>← {value.campaign_id}</Link><strong>{value.video_id}</strong><span>Intentos de referencia para todos los evaluadores</span><span className="spacer" />
        <span data-testid="queue"><progress max={Math.max(1, total)} value={total - left} aria-label="Participantes resueltos" /> {total - left} de {total} participantes resueltos</span>
        {next && <Link className="button" to={`/estudios/${value.campaign_id}/intentos/${next}`}>{value.selection_state === 'pending' ? 'Dejar para después' : 'Siguiente pendiente'}</Link>}</div>
      {value.started ? <div className="notice"><strong>La selección está congelada</strong><p>Ya hay una evaluación iniciada. Para cambiar los intentos, cree una versión nueva del caso.</p></div>
        : !verified ? <VerificationNotice value={verification} />
        : <SelectionEditor value={value} file={verified.video} busy={action.busy} error={action.error} onConfirm={(selection) => void action.run(() => confirmSelection(profile, value, selection, assignments)).then((ok) => { if (ok) navigate(next ? `/estudios/${value.campaign_id}/intentos/${next}` : back) })} confirmLabel={next ? 'Confirmar y seguir' : 'Confirmar intentos'} />}
    </main>
  )
}
