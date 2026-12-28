import { useCallback } from 'react'
import { Link } from 'react-router-dom'
import { adjudicationIdFor } from '../../domain/model.ts'
import { listCampaignAdjudications } from '../../services/adjudications.ts'
import { useProfile } from '../../state/session.ts'
import { useAsync } from '../../state/useAsync.ts'
import { Async } from '../../ui/Async.tsx'
import type { CampaignData } from '../CampaignPage.tsx'
import { adjudicable } from './adjudicable.ts'

export function AdjudicationTab({ data }: { data: CampaignData }) {
  const { role } = useProfile()
  const id = data.campaign.campaign_id
  const state = useAsync(useCallback(() => listCampaignAdjudications(id), [id]))
  const ready = adjudicable(data.cases, data.assignments)
  if (ready.length === 0) return <p className="muted">Aún no hay participantes con dos o tres evaluaciones enviadas y ninguna pendiente.</p>
  return (
    <Async state={state}>{(all) => (
      <>
        <table className="data">
          <thead><tr><th>Participante</th><th>Evaluaciones</th><th>Adjudicación</th><th /></tr></thead>
          <tbody>{ready.map(({ value: c, assignments }) => {
            const found = all.find((a) => a.adjudication_id === adjudicationIdFor(c.case_id, assignments.map((x) => x.revision)))
            return (
              <tr key={c.case_id}><td><b>{c.video_id}</b></td><td>{assignments.length} enviadas</td>
                <td>{!found ? 'Sin empezar' : found.status === 'final' ? `Cerrada por ${found.adjudicator_code}` : `En curso (${found.adjudicator_code})`}</td>
                <td className="right">{role === 'adjudicator' && <Link className="button" to={`/campanas/${id}/adjudicar/${c.case_id}`}>{!found ? 'Adjudicar' : found.status === 'final' ? 'Ver' : 'Continuar'}</Link>}</td></tr>
            )
          })}</tbody>
        </table>
        {role !== 'adjudicator' && <p className="hint">Solo una cuenta con rol de adjudicador, que no haya evaluado el caso, puede resolver discrepancias.</p>}
      </>
    )}</Async>
  )
}
