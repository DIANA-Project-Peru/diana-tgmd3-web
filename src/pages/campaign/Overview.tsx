import { useCallback } from 'react'
import { Link } from 'react-router-dom'
import { reviewIdFor, sameSources } from '../../domain/model.ts'
import { reviewQueue } from '../../domain/results/currency.ts'
import { listCampaignAdjudications } from '../../services/adjudications.ts'
import { listLots } from '../../services/lots.ts'
import { listCampaignReviews } from '../../services/reviews.ts'
import { listRosters, plannedMap } from '../../services/rosters.ts'
import { useAsync } from '../../state/useAsync.ts'
import { Metrics } from '../../ui/Metrics.tsx'
import type { CampaignData } from '../CampaignPage.tsx'
import { ProgressStrip } from './ProgressStrip.tsx'

/** Lotes, distribución pendiente y revisiones del estudio, con enlace a cada sección. */
function Flow({ data }: { data: CampaignData }) {
  const id = data.campaign.campaign_id
  const state = useAsync(useCallback(async () => {
    const [lots, rosters, reviews, adjudications] = await Promise.all([listLots(id), listRosters(id), listCampaignReviews(id), listCampaignAdjudications(id)])
    return { lots, rosters, reviews, adjudications }
  }, [id]))
  if (!state.data) return null
  const { lots, rosters, reviews, adjudications } = state.data
  const queue = reviewQueue(data.cases, data.assignments, plannedMap(rosters))
  const closed = (r: (typeof queue)[number]) => r.mode === 'individual'
    ? reviews.some((x) => x.review_id === reviewIdFor(r.ids[0]) && x.status === 'final')
    : adjudications.some((a) => a.case_id === r.value.case_id && sameSources(a.based_on, r.ids) && a.status === 'final')
  const live = data.assignments.filter((a) => a.status !== 'withdrawn')
  const undistributed = data.cases.filter((c) => c.status === 'active' && !live.some((a) => a.case_id === c.case_id)).length
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Distribución y revisiones</h2>
        <div className="actions">
          <Link className="button" to="?ver=lotes">Lotes</Link>
          <Link className="button" to="?ver=adjudicacion">Revisiones</Link>
          <Link className="button primary" to="/distribucion">Distribución</Link>
        </div>
      </div>
      <Metrics items={[
        ['Lotes abiertos', lots.filter((l) => l.status === 'open').length],
        ['Sin distribuir', undistributed],
        ['Revisiones pendientes', queue.filter((r) => r.state === 'ready' && !closed(r)).length],
        ['Esperando evaluaciones', queue.filter((r) => r.state === 'waiting').length],
        ['Diseño sin definir', queue.filter((r) => r.state === 'undefined').length],
      ]} />
    </section>
  )
}

export function Overview({ data }: { data: CampaignData }) {
  const active = new Set(data.cases.filter(c => c.status === 'active').map(c => c.case_id))
  const byRater = new Map<string, { code: string; total: number; submitted: number }>()
  for (const a of data.assignments) {
    if (!active.has(a.case_id) || a.status === 'withdrawn') continue
    const row = byRater.get(a.rater_uid) ?? { code: a.rater_code, total: 0, submitted: 0 }
    row.total++
    if (a.status === 'submitted') row.submitted++
    byRater.set(a.rater_uid, row)
  }
  const prepare = data.cases.some(c => active.has(c.case_id) && c.selection_state === 'pending')
  return <>
    <ProgressStrip data={data} />
    <Flow data={data} />
    <section className="panel">
      <div className="panel-head">
        <h2>Avance por evaluador</h2>
        <div className="actions">
          {prepare && <Link className="button" to="?ver=preparacion">Preparar intentos</Link>}
          <Link className="button primary" to="?ver=casos">{active.size ? 'Gestionar participantes' : 'Registrar participantes'}</Link>
        </div>
      </div>
      {!byRater.size && <p className="muted">Al asignar participantes verá cuántas evaluaciones ha enviado cada persona.</p>}
      {[...byRater].sort(([,a], [,b]) => a.code.localeCompare(b.code)).map(([uid, row]) =>
        <div className="rater-progress" key={uid}>
          <strong>{row.code}</strong>
          <progress aria-label={`Enviadas por ${row.code}`} max={row.total} value={row.submitted} />
          <span>{row.submitted} de {row.total}</span>
        </div>)}
    </section>
  </>
}
