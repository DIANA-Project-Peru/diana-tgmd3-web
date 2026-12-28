import { useCallback } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { Assignment, Case } from '../domain/model.ts'
import { listCampaignAssignments } from '../services/assignments.ts'
import { confirmSelection, getCase } from '../services/cases.ts'
import { useVerification } from '../state/localFiles.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { SelectionEditor } from '../ui/SelectionEditor.tsx'
import { VerificationNotice } from '../ui/VerificationNotice.tsx'

export function SelectionPage() {
  const { id = '', caseId = '' } = useParams()
  const state = useAsync(useCallback(async () => {
    const [value, all] = await Promise.all([getCase(caseId), listCampaignAssignments(id)])
    if (!value) throw new Error('El caso no existe.')
    return { value, assignments: all.filter((a) => a.case_id === caseId) }
  }, [id, caseId]))
  return <Async state={state}>{(data) => <Editor key={data.value.case_id} {...data} />}</Async>
}

function Editor({ value, assignments }: { value: Case; assignments: Assignment[] }) {
  const profile = useProfile()
  const navigate = useNavigate()
  const verification = useVerification(value)!
  const action = useAction()
  const back = `/campanas/${value.campaign_id}?ver=casos`
  const verified = verification.state === 'verified' ? verification.item : null
  return (
    <main className={verified && !value.started ? 'evaluation' : 'page'}>
      <div className="work-top"><Link className="button" to={back}>← {value.campaign_id}</Link><strong>{value.video_id}</strong><span>Intentos de referencia para todos los evaluadores</span></div>
      {value.started ? <div className="notice"><strong>La selección está congelada</strong><p>Ya hay una evaluación iniciada. Para cambiar los intentos, cree una versión nueva del caso.</p></div>
        : !verified ? <VerificationNotice value={verification} />
        : <SelectionEditor value={value} file={verified.video} busy={action.busy} error={action.error} onConfirm={(selection) => void action.run(() => confirmSelection(profile, value, selection, assignments)).then((ok) => { if (ok) navigate(back) })} />}
    </main>
  )
}
