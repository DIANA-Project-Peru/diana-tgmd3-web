import { Link } from 'react-router-dom'
import type { CampaignData } from '../CampaignPage.tsx'
import { ProgressStrip } from './ProgressStrip.tsx'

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
