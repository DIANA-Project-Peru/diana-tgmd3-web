import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { REVIEW_OUTCOME_LABEL, reviewIdFor, sameSources } from '../../domain/model.ts'
import { adjudicationStatus, REASON_NOT_CURRENT, REVIEW_MODE_LABEL, reviewQueue, reviewStatus, type QueueRow, type ReviewMode } from '../../domain/results/currency.ts'
import { DownloadPanel, type DownloadRow } from '../../drive/DownloadPanel.tsx'
import { listCampaignAdjudications } from '../../services/adjudications.ts'
import { listCampaignReviews } from '../../services/reviews.ts'
import { listRosters, plannedMap, setPlanned } from '../../services/rosters.ts'
import { useProfile } from '../../state/session.ts'
import { useAction, useAsync } from '../../state/useAsync.ts'
import { Async } from '../../ui/Async.tsx'
import { Badge, type Tone } from '../../ui/Badge.tsx'
import { DataTable } from '../../ui/DataTable.tsx'
import { formatDate } from '../../ui/format.ts'
import { Metrics } from '../../ui/Metrics.tsx'
import type { CampaignData } from '../CampaignPage.tsx'
import { ReleaseNotice } from '../ReleaseNotice.tsx'

type Status = 'todo' | 'draft' | 'final' | 'waiting' | 'undefined'
const STATUS_LABEL: Record<Status, [string, Tone]> = { todo: ['Pendiente', 'pending'], draft: ['En curso', 'progress'], final: ['Cerrada', 'ok'], waiting: ['Esperando evaluaciones', 'wait'], undefined: ['Diseño sin definir', 'wait'] }

export function AdjudicationTab({ data, reload }: { data: CampaignData; reload?: () => Promise<void> }) {
  const { role } = useProfile()
  const id = data.campaign.campaign_id
  const action = useAction()
  const state = useAsync(useCallback(async () => {
    const [adjudications, reviews, rosters] = await Promise.all([listCampaignAdjudications(id), listCampaignReviews(id), listRosters(id)])
    return { adjudications, reviews, rosters }
  }, [id]))
  const [mode, setMode] = useState<ReviewMode | ''>('')
  const [show, setShow] = useState<'open' | 'all' | 'final'>('open')
  const [lot, setLot] = useState('')
  const [incident, setIncident] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const cases = new Map(data.cases.map((c) => [c.case_id, c]))
  const lots = [...new Set(data.assignments.map((a) => a.lot_id).filter((l): l is string => Boolean(l)))].sort()
  const view = (caseId: string, recordId: string, individual: boolean) => `/estudios/${id}/${individual ? 'revisar-individual' : 'revisar'}/${caseId}?registro=${recordId}`

  return (
    <Async state={state}>{({ adjudications, reviews, rosters }) => {
      const planned = plannedMap(rosters)
      const queue = reviewQueue(data.cases, data.assignments, planned)
      const status = (r: QueueRow): { status: Status; record: { id: string; code: string; outcome?: string } | null } => {
        if (r.state === 'undefined') return { status: 'undefined', record: null }
        if (r.state === 'waiting') return { status: 'waiting', record: null }
        if (r.mode === 'individual') {
          const found = reviews.find((x) => x.review_id === reviewIdFor(r.ids[0]))
          return { status: !found ? 'todo' : found.status === 'final' ? 'final' : 'draft', record: found ? { id: found.review_id, code: found.reviewer_code, outcome: found.outcome ? REVIEW_OUTCOME_LABEL[found.outcome] : undefined } : null }
        }
        const found = adjudications.find((a) => a.case_id === r.value.case_id && sameSources(a.based_on, r.ids))
        return { status: !found ? 'todo' : found.status === 'final' ? 'final' : 'draft', record: found ? { id: found.adjudication_id, code: found.adjudicator_code } : null }
      }
      const rows = queue.map((r) => ({ ...r, ...status(r), lots: [...new Set(data.assignments.filter((a) => a.case_id === r.value.case_id && a.lot_id).map((a) => a.lot_id!))], incident: data.assignments.some((a) => a.case_id === r.value.case_id && a.incident) }))
      const visible = rows.filter((r) => (!mode || r.mode === mode) && (!lot || r.lots.includes(lot)) && (!incident || r.incident)
        && (show === 'all' || (show === 'final' ? r.status === 'final' : r.status !== 'final')))
        .sort((a, b) => ['draft', 'todo', 'waiting', 'undefined', 'final'].indexOf(a.status) - ['draft', 'todo', 'waiting', 'undefined', 'final'].indexOf(b.status) || a.value.video_id.localeCompare(b.value.video_id, 'es', { numeric: true }))
      const count = (s: Status) => rows.filter((r) => r.status === s).length
      const undefinedRows = rows.filter((r) => r.status === 'undefined')
      const past = [
        ...adjudications.flatMap((a) => { const reason = adjudicationStatus(a, cases.get(a.case_id), data.assignments); return reason && reason !== 'draft' ? [{ id: a.adjudication_id, case_id: a.case_id, video: a.video_id, code: a.adjudicator_code, final: a.status === 'final', reason, at: a.finalized_at ?? a.updated_at, individual: false }] : [] }),
        ...reviews.flatMap((r) => { const reason = reviewStatus(r, cases.get(r.case_id), data.assignments, planned.get(r.case_id)); return reason && reason !== 'draft' ? [{ id: r.review_id, case_id: r.case_id, video: r.video_id, code: r.reviewer_code, final: r.status === 'final', reason, at: r.finalized_at ?? r.updated_at, individual: true }] : [] }),
      ]
      const downloads: DownloadRow[] = visible.filter((r) => r.status === 'todo' || r.status === 'draft').map((r) => ({ case_id: r.value.case_id, video_id: r.value.video_id, size: r.value.video_size, video_sha256: r.value.video_sha256, csv_sha256: r.value.csv_sha256, pending: true }))
      return (
        <>
          <Metrics items={[
            ['Por resolver', count('todo')], ['En curso', count('draft')], ['Cerradas', count('final')],
            ['Esperando evaluaciones', count('waiting')], ['Individuales', rows.filter((r) => r.mode === 'individual').length], ['Concordancia', rows.filter((r) => r.mode === 'concordance').length],
          ]} />
          {role === 'adjudicator' && <ReleaseNotice assignments={[]} />}
          {role === 'adjudicator' && downloads.length > 0 && <DownloadPanel title="Videos para revisar" rows={downloads} selected={selected} onSelected={setSelected} />}
          {role !== 'adjudicator' && undefinedRows.length > 0 && (
            <div className="notice warn">
              <strong>{undefinedRows.length} participantes con una sola evaluación y sin diseño definido</strong>
              <p>Se asignaron antes de que existiera la revisión individual. Indique si esa evaluación única es la prevista (revisión individual) o si el caso espera otra evaluación para compararla.</p>
              <div className="actions">
                <button type="button" disabled={action.busy} onClick={() => void action.run(async () => { await setPlanned(rosters, undefinedRows.map((r) => r.value.case_id), 1); await state.reload(); await reload?.() })}>Definir como revisión individual</button>
                <button type="button" disabled={action.busy} onClick={() => void action.run(async () => { await setPlanned(rosters, undefinedRows.map((r) => r.value.case_id), 2); await state.reload(); await reload?.() })}>Esperan una segunda evaluación</button>
              </div>
              {action.error && <p role="alert">{action.error}</p>}
            </div>
          )}
          <div className="filters">
            <label className="field">Modalidad<select value={mode} onChange={(e) => setMode(e.target.value as ReviewMode | '')}><option value="">Todas</option>{(Object.keys(REVIEW_MODE_LABEL) as ReviewMode[]).map((m) => <option key={m} value={m}>{REVIEW_MODE_LABEL[m]}</option>)}</select></label>
            {lots.length > 0 && <label className="field">Lote<select value={lot} onChange={(e) => setLot(e.target.value)}><option value="">Todos los lotes</option>{lots.map((l) => <option key={l}>{l}</option>)}</select></label>}
            <label className="check"><input type="checkbox" checked={incident} onChange={(e) => setIncident(e.target.checked)} /> Solo con incidencias</label>
            <div className="chips" role="group" aria-label="Estado">{([['open', 'Por hacer'], ['final', 'Cerradas'], ['all', 'Todas']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div>
          </div>
          {visible.length === 0 ? <div className="notice"><h3>Nada que revisar con estos filtros</h3><p>Una evaluación individual aparece cuando se envía. Un caso de concordancia, cuando llegan todas sus evaluaciones.</p></div> : (
            <DataTable>
              <thead><tr>{role === 'adjudicator' && <th><span className="sr">Seleccionar</span></th>}<th>Participante</th><th className="num">Evaluaciones</th><th>Modalidad</th><th>Estado</th><th /></tr></thead>
              <tbody>{visible.map((r) => {
                const [label, tone] = STATUS_LABEL[r.status]
                const individual = r.mode === 'individual'
                return (
                  <tr key={r.value.case_id}>
                    {role === 'adjudicator' && <td><input type="checkbox" aria-label={`Seleccionar ${r.value.video_id}`} disabled={r.status !== 'todo' && r.status !== 'draft'} checked={selected.has(r.value.case_id)} onChange={(e) => { const s = new Set(selected); if (e.target.checked) s.add(r.value.case_id); else s.delete(r.value.case_id); setSelected(s) }} /></td>}
                    <td><b>{r.value.video_id}</b>{r.lots.length > 0 && <><br /><small>{r.lots.join(', ')}</small></>}{r.incident && <><br /><small className="tone bad">Con incidencia</small></>}</td>
                    <td className="num">{r.ids.length}{r.planned && r.planned > r.ids.length ? ` de ${r.planned}` : ''}</td>
                    <td><Badge tone={individual ? 'info' : r.mode === 'concordance' ? 'progress' : 'wait'}>{REVIEW_MODE_LABEL[r.mode]}</Badge></td>
                    <td><Badge tone={tone}>{label}{r.record && r.status !== 'todo' ? ` · ${r.record.code}` : ''}</Badge>{r.record?.outcome && r.status === 'final' && <><br /><small>{r.record.outcome}</small></>}</td>
                    <td className="right">
                      {role === 'adjudicator' && (r.status === 'todo' || r.status === 'draft') && <Link className="button primary" to={`/estudios/${id}/${individual ? 'revisar-individual' : 'revisar'}/${r.value.case_id}`}>{r.status === 'todo' ? 'Revisar' : 'Continuar'}</Link>}
                      {r.status === 'final' && r.record && <Link className="button" to={view(r.value.case_id, r.record.id, individual)}>Ver</Link>}
                    </td>
                  </tr>
                )
              })}</tbody>
            </DataTable>
          )}
          {role !== 'adjudicator' && <p className="hint">Solo una cuenta con rol de revisor, que no haya evaluado el caso, puede revisar. Una revisión individual no es concordancia entre evaluadores.</p>}
          {past.length > 0 && (
            <details open className="block"><summary>{past.length} {past.length === 1 ? 'revisión histórica' : 'revisiones históricas'}</summary>
              <DataTable><thead><tr><th>Participante</th><th>Revisor</th><th>Modalidad</th><th>Estado</th><th>Por qué no es vigente</th><th>Fecha</th><th /></tr></thead>
                <tbody>{past.map((p) => <tr key={p.id}><td>{p.video}</td><td>{p.code}</td><td>{p.individual ? 'Individual' : 'Concordancia'}</td><td>{p.final ? 'Cerrada' : 'Sin cerrar'}</td><td>{REASON_NOT_CURRENT[p.reason]}</td><td>{formatDate(p.at)}</td><td className="right"><Link className="button" to={view(p.case_id, p.id, p.individual)}>Consultar</Link></td></tr>)}</tbody></DataTable>
            </details>
          )}
        </>
      )
    }}</Async>
  )
}
