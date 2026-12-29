import { useCallback, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import type { Assignment, Campaign, Case } from '../domain/model.ts'
import { listCampaignAssignments } from '../services/assignments.ts'
import { getCampaign, updateCampaign } from '../services/campaigns.ts'
import { listCases } from '../services/cases.ts'
import { listAudit } from '../services/adjudications.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { Badge } from '../ui/Badge.tsx'
import { DataTable } from '../ui/DataTable.tsx'
import { formatDate } from '../ui/format.ts'
import { AssignmentsTab } from './campaign/AssignmentsTab.tsx'
import { CasesTab } from './campaign/CasesTab.tsx'
import { PreparationTab } from './campaign/PreparationTab.tsx'
import { ProgressStrip } from './campaign/ProgressStrip.tsx'
import { ResultsTab } from './campaign/ResultsTab.tsx'
import { AdjudicationTab } from './campaign/AdjudicationTab.tsx'

export interface CampaignData { campaign: Campaign; cases: Case[]; assignments: Assignment[] }

const TABS = { casos: 'Participantes', preparacion: 'Preparación', asignaciones: 'Asignaciones', adjudicacion: 'Adjudicación', resultados: 'Resultados', registro: 'Registro' } as const
type Tab = keyof typeof TABS

export function CampaignPage() {
  const { id = '' } = useParams()
  const { role } = useProfile()
  const [params, setParams] = useSearchParams()
  const available: Tab[] = role === 'adjudicator' ? ['adjudicacion'] : ['casos', 'preparacion', 'asignaciones', 'adjudicacion', 'resultados', 'registro']
  const requested = params.get('ver') as Tab
  const tab = available.includes(requested) ? requested : available[0]
  const action = useAction()
  const [notice, setNotice] = useState('')
  const state = useAsync(useCallback(async (): Promise<CampaignData> => {
    const [campaign, cases, assignments] = await Promise.all([getCampaign(id), listCases(id), listCampaignAssignments(id)])
    if (!campaign) throw new Error('La campaña no existe.')
    return { campaign, cases, assignments }
  }, [id]))
  const manages = role !== 'adjudicator'
  return (
    <main className="page">
      <p><Link to="/campanas">← {manages ? 'Campañas' : 'Adjudicación'}</Link></p>
      <Async state={state}>{(data) => (
        <>
          <div className="page-head">
            <div><h1>{data.campaign.campaign_id}<small>{data.campaign.name}</small><Badge tone={data.campaign.status === 'active' ? 'progress' : 'pending'}>{data.campaign.status === 'active' ? 'Activa' : 'Cerrada'}</Badge></h1></div>
            <div className="actions">
              <button type="button" onClick={() => void state.reload()}>Actualizar</button>
              {manages && <button type="button" disabled={action.busy} onClick={() => { const closing = data.campaign.status === 'active'; if (!closing || window.confirm('Una campaña cerrada no admite participantes nuevos. Las evaluaciones en curso continúan. ¿Cerrarla?')) void action.run(async () => { await updateCampaign(id, { status: closing ? 'closed' : 'active' }); await state.reload() }) }}>{data.campaign.status === 'active' ? 'Cerrar campaña' : 'Reabrir campaña'}</button>}
            </div>
          </div>
          {action.error && <p role="alert">{action.error}</p>}
          <ProgressStrip data={data} />
          {available.length > 1 && <div className="sections" role="group" aria-label="Secciones">{available.map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => { setNotice(''); setParams({ ver: t }) }}>{TABS[t]}</button>)}</div>}
          {notice && <p className="notice done" role="status">{notice}</p>}
          {tab === 'casos' && <CasesTab data={data} reload={state.reload} notify={setNotice} />}
          {tab === 'preparacion' && <PreparationTab data={data} reload={state.reload} />}
          {tab === 'asignaciones' && <AssignmentsTab data={data} reload={state.reload} />}
          {tab === 'adjudicacion' && <AdjudicationTab data={data} />}
          {tab === 'resultados' && <ResultsTab data={data} />}
          {tab === 'registro' && <AuditTab campaignId={id} />}
        </>
      )}</Async>
    </main>
  )
}

const AUDIT_LABEL: Record<string, string> = {
  selection_confirmed: 'Intentos confirmados', laterality_recorded: 'Lateralidad registrada', case_superseded: 'Caso sustituido', assignment_reopened: 'Evaluación reabierta',
  assignment_withdrawn: 'Asignación retirada', evaluation_submitted: 'Evaluación enviada', adjudication_final: 'Adjudicación cerrada',
}

function AuditTab({ campaignId }: { campaignId: string }) {
  const state = useAsync(useCallback(() => listAudit(campaignId), [campaignId]))
  const time = (value: unknown) => (value as { toMillis(): number }).toMillis()
  return (
    <Async state={state}>{(rows) => rows.length === 0 ? <p className="muted">Todavía no hay operaciones registradas.</p> : (
      <DataTable>
        <thead><tr><th>Fecha</th><th>Operación</th><th>Documento</th><th>Motivo o detalle</th></tr></thead>
        <tbody>{[...rows].sort((a, b) => time(b.at) - time(a.at)).map((e) => <tr key={`${e.target}/${e.type}/${time(e.at)}`}><td>{formatDate(e.at)}</td><td>{AUDIT_LABEL[e.type] ?? e.type}</td><td><code>{e.target.split('/')[1]}</code></td><td>{e.detail}</td></tr>)}</tbody>
      </DataTable>
    )}</Async>
  )
}
