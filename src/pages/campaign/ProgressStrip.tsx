import type { CampaignData } from '../CampaignPage.tsx'
import { adjudicable } from '../../domain/results/currency.ts'

export function ProgressStrip({ data: { cases, assignments } }: { data: CampaignData }) {
  const active = cases.filter((c) => c.status === 'active')
  const ids = new Set(active.map((c) => c.case_id))
  const current = assignments.filter((a) => a.status !== 'withdrawn' && ids.has(a.case_id))
  const count = (...states: string[]) => current.filter((a) => states.includes(a.status)).length
  const submitted = count('submitted')
  const facts: [string, string | number][] = [
    ['Participantes', active.length],
    ['Evaluadores', new Set(current.map((a) => a.rater_uid)).size],
    ['Sin empezar', count('assigned', 'reopened')],
    ['En progreso', count('in_progress')],
    ['Enviadas', `${submitted} de ${current.length}${current.length > 0 ? ` (${Math.round((submitted / current.length) * 100)} %)` : ''}`],
    ['Intentos por elegir', active.filter((c) => c.selection_state === 'pending').length],
    ['Incidencias', current.filter((a) => a.incident && a.status !== 'submitted').length],
    ['Listos para comparar', adjudicable(active, assignments).length],
  ]
  return <dl className="facts">{facts.map(([k, v]) => <div key={k} className={k === 'Enviadas' ? 'key' : undefined}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}
