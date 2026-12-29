import { useCallback } from 'react'
import { Link } from 'react-router-dom'
import { sameSources } from '../../domain/model.ts'
import { adjudicable, adjudicationStatus, REASON_NOT_CURRENT } from '../../domain/results/currency.ts'
import { listCampaignAdjudications } from '../../services/adjudications.ts'
import { useProfile } from '../../state/session.ts'
import { useAsync } from '../../state/useAsync.ts'
import { Async } from '../../ui/Async.tsx'
import { Badge } from '../../ui/Badge.tsx'
import { DataTable } from '../../ui/DataTable.tsx'
import { formatDate } from '../../ui/format.ts'
import type { CampaignData } from '../CampaignPage.tsx'

export function AdjudicationTab({ data }: { data: CampaignData }) {
  const { role } = useProfile()
  const id = data.campaign.campaign_id
  const state = useAsync(useCallback(() => listCampaignAdjudications(id), [id]))
  const ready = adjudicable(data.cases, data.assignments)
  const cases = new Map(data.cases.map((c) => [c.case_id, c]))
  const view = (caseId: string, adjudicationId: string) => `/campanas/${id}/adjudicar/${caseId}?registro=${adjudicationId}`
  return (
    <Async state={state}>{(all) => {
      const past = all.flatMap((a) => { const reason = adjudicationStatus(a, cases.get(a.case_id), data.assignments); return reason && reason !== 'draft' ? [{ a, reason }] : [] })
      return (
        <>
          {ready.length === 0 ? <div className="notice"><h3>Nada que adjudicar por ahora</h3><p>Aún no hay participantes con dos o tres evaluaciones enviadas y ninguna pendiente.</p></div> : (
            <DataTable>
              <thead><tr><th>Participante</th><th>Evaluaciones</th><th>Adjudicación</th><th /></tr></thead>
              <tbody>{ready.map(({ value: c, ids }) => {
                const found = all.find((a) => a.case_id === c.case_id && sameSources(a.based_on, ids))
                return (
                  <tr key={c.case_id}><td><b>{c.video_id}</b></td><td>{ids.length} enviadas</td>
                    <td><Badge tone={!found ? 'pending' : found.status === 'final' ? 'ok' : 'progress'}>{!found ? 'Sin empezar' : found.status === 'final' ? `Cerrada por ${found.adjudicator_code}` : `En curso (${found.adjudicator_code})`}</Badge></td>
                    <td className="right">
                      {role === 'adjudicator' && found?.status !== 'final' && <Link className="button primary" to={`/campanas/${id}/adjudicar/${c.case_id}`}>{!found ? 'Adjudicar' : 'Continuar'}</Link>}
                      {found?.status === 'final' && <Link className="button" to={view(c.case_id, found.adjudication_id)}>Ver</Link>}
                    </td></tr>
                )
              })}</tbody>
            </DataTable>
          )}
          {role !== 'adjudicator' && <p className="hint">Solo una cuenta con rol de adjudicador, que no haya evaluado el caso, puede resolver discrepancias.</p>}
          {past.length > 0 && (
            <details open className="block"><summary>{past.length} {past.length === 1 ? 'adjudicación histórica' : 'adjudicaciones históricas'}</summary>
              <DataTable><thead><tr><th>Participante</th><th>Adjudicador</th><th>Estado</th><th>Por qué no es vigente</th><th>Fecha</th><th /></tr></thead>
                <tbody>{past.map(({ a, reason }) => <tr key={a.adjudication_id}><td>{a.video_id}</td><td>{a.adjudicator_code}</td><td>{a.status === 'final' ? 'Cerrada' : 'Sin cerrar'}</td><td>{REASON_NOT_CURRENT[reason]}</td><td>{formatDate(a.finalized_at ?? a.updated_at)}</td><td className="right"><Link className="button" to={view(a.case_id, a.adjudication_id)}>Consultar</Link></td></tr>)}</tbody></DataTable>
            </details>
          )}
        </>
      )
    }}</Async>
  )
}
