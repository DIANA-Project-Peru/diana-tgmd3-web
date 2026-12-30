import { Metrics } from '../../ui/Metrics.tsx'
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
  const state = useAsync(useCallback(() => listCampaignAdjudications(data.campaign.campaign_id), [data]))
  const ready = adjudicable(data.cases, data.assignments)
  const cases = new Map(data.cases.map((c) => [c.case_id, c]))
  const view = (caseId: string, adjudicationId: string) => `/estudios/${id}/revisar/${caseId}?registro=${adjudicationId}`
  return (
    <Async state={state}>{(all) => {
      const rows = ready.map(({ value, ids }) => ({
        value, ids, found: all.find(a => a.case_id === value.case_id && sameSources(a.based_on, ids)),
      }))
      rows.sort((a, b) => Number(a.found?.status === 'final') - Number(b.found?.status === 'final'))
      const closed = rows.filter(r => r.found?.status === 'final').length
      const past = all.flatMap((a) => { const reason = adjudicationStatus(a, cases.get(a.case_id), data.assignments); return reason && reason !== 'draft' ? [{ a, reason }] : [] })
      return (
        <>
          <Metrics items={[
            ['Por resolver', rows.length - closed],
            ['En curso', rows.filter(r => r.found?.status === 'draft').length],
            ['Cerradas', closed],
            ['Con evaluaciones completas', rows.length],
          ]} />
          {ready.length === 0 ? <div className="notice"><h3>Nada que revisar por ahora</h3><p>Aún no hay participantes con dos o tres evaluaciones enviadas y ninguna pendiente.</p></div> : (
            <DataTable>
              <thead><tr><th>Participante</th><th>Evaluaciones</th><th>Revisión</th><th /></tr></thead>
              <tbody>{rows.map(({ value: c, ids, found }) => {
                return (
                  <tr key={c.case_id}><td><b>{c.video_id}</b></td><td>{ids.length} enviadas</td>
                    <td><Badge tone={!found ? 'pending' : found.status === 'final' ? 'ok' : 'progress'}>{!found ? 'Sin empezar' : found.status === 'final' ? `Cerrada por ${found.adjudicator_code}` : `En curso (${found.adjudicator_code})`}</Badge></td>
                    <td className="right">
                      {role === 'adjudicator' && found?.status !== 'final' && <Link className="button primary" to={`/estudios/${id}/revisar/${c.case_id}`}>{!found ? 'Revisar' : 'Continuar'}</Link>}
                      {found?.status === 'final' && <Link className="button" to={view(c.case_id, found.adjudication_id)}>Ver</Link>}
                    </td></tr>
                )
              })}</tbody>
            </DataTable>
          )}
          {role !== 'adjudicator' && <p className="hint">Solo una cuenta con rol de revisor, que no haya evaluado el caso, puede resolver discrepancias.</p>}
          {past.length > 0 && (
            <details open className="block"><summary>{past.length} {past.length === 1 ? 'revisión histórica' : 'revisiones históricas'}</summary>
              <DataTable><thead><tr><th>Participante</th><th>Revisor</th><th>Estado</th><th>Por qué no es vigente</th><th>Fecha</th><th /></tr></thead>
                <tbody>{past.map(({ a, reason }) => <tr key={a.adjudication_id}><td>{a.video_id}</td><td>{a.adjudicator_code}</td><td>{a.status === 'final' ? 'Cerrada' : 'Sin cerrar'}</td><td>{REASON_NOT_CURRENT[reason]}</td><td>{formatDate(a.finalized_at ?? a.updated_at)}</td><td className="right"><Link className="button" to={view(a.case_id, a.adjudication_id)}>Consultar</Link></td></tr>)}</tbody></DataTable>
            </details>
          )}
        </>
      )
    }}</Async>
  )
}
