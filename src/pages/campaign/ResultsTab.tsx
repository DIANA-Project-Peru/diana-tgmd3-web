import { useState } from 'react'
import { getCatalog } from '../../domain/tgmd3/catalog.ts'
import { agreement } from '../../domain/comparison/compare.ts'
import { criterionRows, fromAdjudication, fromEvaluation, pairRows, participantRows, skillRows, toCsv, toJson, type ExportRecord } from '../../domain/export/export.ts'
import type { Decision } from '../../domain/tgmd3/types.ts'
import { listCampaignAdjudications } from '../../services/adjudications.ts'
import { listCampaignSubmitted } from '../../services/evaluations.ts'
import { useAction } from '../../state/useAsync.ts'
import { download } from '../../ui/format.ts'
import type { CampaignData } from '../CampaignPage.tsx'

const pct = (x: number | null) => (x === null ? '—' : `${(x * 100).toFixed(1).replace('.', ',')} %`)
const dec = (x: number | null) => (x === null ? '—' : x.toFixed(2).replace('.', ','))

export function ResultsTab({ data: { campaign, cases, assignments } }: { data: CampaignData }) {
  const [records, setRecords] = useState<ExportRecord[] | null>(null)
  const [scope, setScope] = useState<'current' | 'all'>('current')
  const action = useAction()
  const load = () => action.run(async () => {
    const [evaluations, adjudications] = await Promise.all([listCampaignSubmitted(campaign.campaign_id), listCampaignAdjudications(campaign.campaign_id)])
    const byId = new Map(cases.map((c) => [c.case_id, c]))
    setRecords([
      ...evaluations.flatMap((e) => (byId.has(e.case_id) ? [fromEvaluation(e, byId.get(e.case_id)!)] : [])),
      ...adjudications.filter((a) => a.status === 'final').flatMap((a) => (byId.has(a.case_id) ? [fromAdjudication(a, byId.get(a.case_id)!)] : [])),
    ])
  })
  if (!records) {
    return <div className="notice"><strong>Resultados de las evaluaciones enviadas</strong><p>Se descargan solo al pedirlos. Los borradores no se incluyen.</p>{action.error && <p role="alert">{action.error}</p>}<button type="button" className="primary" disabled={action.busy} onClick={() => void load()}>{action.busy ? 'Cargando…' : 'Cargar resultados'}</button></div>
  }
  // Vigentes: última revisión enviada, en la versión activa del caso y con asignación no retirada.
  const live = new Map(assignments.filter((a) => a.status === 'submitted').map((a) => [`${a.assignment_id}__r${a.revision}`, a]))
  const isCurrent = (r: ExportRecord) => r.case.status === 'active' && (r.record_type === 'evaluation' ? live.has(r.record_id) : r.based_on.every((id) => live.has(id)))
  const rows = scope === 'all' ? records : records.filter(isCurrent)
  const evaluations = rows.filter((r) => r.record_type === 'evaluation')
  const pairs = pairRows(records.filter(isCurrent))
  const name = `TGMD3_${campaign.campaign_id}`
  const csv = (suffix: string, build: () => ReturnType<typeof skillRows>) => () => download(`${name}_${suffix}.csv`, toCsv(build()), 'text/csv')
  const binary = (p: (typeof pairs)[number]): [Decision, Decision] => [p.decision_a as Decision, p.decision_b as Decision]
  const criteria = getCatalog(campaign.catalog_version).skills.map((s) => ({ skill: s, own: pairs.filter((p) => p.action === s.id) }))
  return (
    <>
      <div className="toolbar">
        <strong>{evaluations.length} evaluaciones y {rows.length - evaluations.length} adjudicaciones</strong>
        <select aria-label="Alcance" value={scope} onChange={(e) => setScope(e.target.value as 'current' | 'all')}><option value="current">Solo vigentes</option><option value="all">Todas, con revisiones y versiones anteriores</option></select>
        <button type="button" disabled={action.busy} onClick={() => void load()}>Actualizar resultados</button>
      </div>
      {action.error && <p role="alert">{action.error}</p>}
      <div className="actions left">
        <button type="button" disabled={rows.length === 0} onClick={csv('criterios', () => criterionRows(rows))}>CSV por criterio</button>
        <button type="button" disabled={rows.length === 0} onClick={csv('habilidades', () => skillRows(rows))}>CSV por habilidad</button>
        <button type="button" disabled={rows.length === 0} onClick={csv('participantes', () => participantRows(rows))}>CSV por participante</button>
        <button type="button" disabled={pairs.length === 0} onClick={csv('pares', () => pairs)}>CSV de pares de evaluadores</button>
        <button type="button" disabled={rows.length === 0} onClick={() => download(`${name}.json`, toJson(rows), 'application/json')}>JSON completo</button>
      </div>
      <h2>Participantes</h2>
      <table className="data">
        <thead><tr><th>Participante</th><th>Evaluador</th><th className="num">Locomoción (46)</th><th className="num">Pelota (54)</th><th className="num">Total (100)</th></tr></thead>
        <tbody>{participantRows(rows).map((r) => <tr key={r.record_id}><td>{r.video_id}{Number(r.case_version) > 1 && <small> · versión {r.case_version}</small>}</td><td>{r.record_type === 'adjudication' ? `Adjudicada por ${r.evaluator_id}` : r.evaluator_id}{Number(r.evaluation_revision) > 1 && <small> · revisión {r.evaluation_revision}</small>}</td>{(['locomotor_score', 'ball_skills_score', 'total_score'] as const).map((k) => <td key={k} className="num">{r[k] === 'NA' ? 'No computable' : r[k]}</td>)}</tr>)}</tbody>
      </table>
      {pairs.length > 0 && (
        <>
          <h2>Concordancia entre evaluadores</h2>
          <p className="hint">Acuerdo y kappa de Cohen sobre decisiones 1/0 de cada par de evaluadores del mismo participante. Es exploratorio: agrupa casillas que no son independientes. Haga el análisis definitivo con el CSV de pares.</p>
          <table className="data compact">
            <thead><tr><th>Habilidad</th><th className="num">Pares 1/0</th><th className="num">Excluidos</th><th className="num">Acuerdo</th><th className="num">Kappa</th></tr></thead>
            <tbody>{[...criteria.map(({ skill, own }) => [skill.name_es, own] as const), ['Total', pairs] as const].map(([label, own]) => {
              const r = agreement(own.map(binary))
              return <tr key={label} className={label === 'Total' ? 'total' : ''}><td>{label}</td><td className="num">{r.n}</td><td className="num">{r.excluded}</td><td className="num">{pct(r.percent)}</td><td className="num">{dec(r.kappa)}</td></tr>
            })}</tbody>
          </table>
        </>
      )}
    </>
  )
}
