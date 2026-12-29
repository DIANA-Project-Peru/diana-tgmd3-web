import { useState } from 'react'
import { getCatalog } from '../../domain/tgmd3/catalog.ts'
import { agreement } from '../../domain/comparison/compare.ts'
import { assignmentRows, criterionRows, inScope, manifest, pairRows, participantRows, recordsFrom, skillRows, toCsv, toJson, type ExportContext, type Row, type Scope } from '../../domain/export/export.ts'
import { zip } from '../../domain/export/zip.ts'
import { REASON_NOT_CURRENT, validityKey, type NotCurrentReason, type Snapshot } from '../../domain/results/currency.ts'
import type { Decision } from '../../domain/tgmd3/types.ts'
import { sha256Hex } from '../../media/inventory.ts'
import { loadSnapshot } from '../../services/results.ts'
import { useAction } from '../../state/useAsync.ts'
import { DataTable } from '../../ui/DataTable.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { download } from '../../ui/format.ts'
import { APP_VERSION } from '../../version.ts'
import type { CampaignData } from '../CampaignPage.tsx'

const pct = (x: number | null) => (x === null ? '—' : `${(x * 100).toFixed(1).replace('.', ',')} %`)
const dec = (x: number | null) => (x === null ? '—' : x.toFixed(2).replace('.', ','))
const SCOPES: Record<Scope, string> = { current: 'Vigentes', adjudicated: 'Adjudicados', historical: 'Históricos' }
const SCOPE_HINT: Record<Scope, string> = {
  current: 'Puntuaciones originales de cada evaluador, en su última revisión y en la versión activa del caso.',
  adjudicated: 'Decisión final de las adjudicaciones cuyas fuentes son exactamente las evaluaciones vigentes.',
  historical: 'Revisiones anteriores, asignaciones retiradas, versiones sustituidas y adjudicaciones que dejaron de ser vigentes. No los mezcle con los vigentes.',
}
const SUFFIX: Record<Scope, string> = { current: 'vigentes', adjudicated: 'adjudicados', historical: 'historicos' }
const RESULT_FILES = { criterios: criterionRows, habilidades: skillRows, participantes: participantRows } as const

export function ResultsTab({ data: { campaign } }: { data: CampaignData }) {
  const id = campaign.campaign_id
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [scope, setScope] = useState<Scope>('current')
  const [notice, setNotice] = useState('')
  const action = useAction()
  const name = `TGMD3_${id}`

  /** Toda exportación parte de una lectura nueva y coherente, nunca de lo que había en pantalla. */
  const fresh = async () => {
    const next = await loadSnapshot(id)
    setNotice(snapshot && validityKey(snapshot) !== validityKey(next) ? 'La campaña cambió desde la última lectura. Se usaron los datos actualizados.' : '')
    setSnapshot(next)
    return next
  }
  const context = (): ExportContext => ({ exported_at: new Date().toISOString() })
  const save = (file: string, build: (s: Snapshot, x: ExportContext) => string, type = 'text/csv') => () =>
    void action.run(async () => { const s = await fresh(); download(`${name}_${file}`, build(s, context()), type) })
  const selected = (s: Snapshot) => recordsFrom(s).filter(inScope(scope))

  const bundle = () => action.run(async () => {
    const s = await fresh()
    const x = context()
    const records = recordsFrom(s)
    const files: { name: string; text: string; rows: number | null }[] = []
    const csv = (file: string, rows: Row[]) => { if (rows.length > 0) files.push({ name: file, text: toCsv(rows), rows: rows.length }) }
    for (const k of ['current', 'adjudicated', 'historical'] as const) {
      const own = records.filter(inScope(k))
      for (const [kind, build] of Object.entries(RESULT_FILES)) csv(`${SUFFIX[k]}/${kind}.csv`, build(own, x))
      if (own.length > 0) files.push({ name: `${SUFFIX[k]}/registros.json`, text: toJson(own, x), rows: null })
    }
    csv('vigentes/pares.csv', pairRows(records))
    csv('asignaciones.csv', assignmentRows(s, x))
    const listed = await Promise.all(files.map(async (f) => ({ name: f.name, rows: f.rows, sha256: await sha256Hex(new TextEncoder().encode(f.text).buffer) })))
    const about = { name: 'manifiesto.json', text: JSON.stringify(manifest(s, x, id, APP_VERSION, listed), null, 2) }
    download(`${name}_${x.exported_at.slice(0, 19).replaceAll(':', '')}.zip`, zip([about, ...files]), 'application/zip')
  })

  if (!snapshot) {
    return <div className="panel"><h3>Resultados de las evaluaciones enviadas</h3><p className="muted">Se descargan solo al pedirlos. Los borradores no se incluyen.</p>{action.error && <p role="alert">{action.error}</p>}<button type="button" className="primary" disabled={action.busy} onClick={() => void action.run(fresh)}>{action.busy ? 'Cargando…' : 'Cargar resultados'}</button></div>
  }
  const records = recordsFrom(snapshot)
  const count = (k: Scope) => records.filter(inScope(k)).length
  const rows = selected(snapshot)
  const pairs = pairRows(records)
  const about = manifest(snapshot, { exported_at: '' }, id, APP_VERSION, [])
  const binary = (p: Row): [Decision, Decision] => [p.decision_a as Decision, p.decision_b as Decision]
  const people = participantRows(rows, { exported_at: '' })
  const facts: [string, string | number][] = [
    ['Registros en este conjunto', rows.length],
    ['Participantes', new Set(people.map((r) => r.video_id)).size],
    ['Total computable', `${people.filter((r) => r.total_score !== 'NA').length} de ${people.length}`],
    ['Casillas no observables', people.reduce((n, r) => n + Number(r.decisions_not_observable), 0)],
    ...(scope === 'current' ? [['Casillas comparadas', pairs.length], ['Discrepancias', pairs.filter((p) => String(p.agree) === '0').length]] as [string, number][] : []),
  ]
  return (
    <>
      <div className="toolbar">
        <div className="chips" role="group" aria-label="Conjunto de resultados">{(Object.keys(SCOPES) as Scope[]).map((k) => <button key={k} type="button" aria-pressed={k === scope} onClick={() => setScope(k)}>{SCOPES[k]} ({count(k)})</button>)}</div>
        <button type="button" disabled={action.busy} onClick={() => void action.run(fresh)}>Actualizar resultados</button>
        <span className="spacer" />
        <button type="button" className="primary" disabled={action.busy || records.length === 0} onClick={() => void bundle()}><Icon name="download" />Exportar todo (ZIP)</button>
      </div>
      {action.error && <p role="alert">{action.error}</p>}
      {notice && <p className="notice done" role="status">{notice}</p>}
      {about.consistency_notes.length > 0 && <div className="notice warn" data-testid="consistency"><strong>Antes de usar estos resultados</strong><ul>{about.consistency_notes.map((n) => <li key={n}>{n}</li>)}</ul></div>}
      <p className="hint">{SCOPE_HINT[scope]}</p>
      <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <h2>{SCOPES[scope]}</h2>
      {rows.length === 0 ? <p className="muted">No hay registros en este conjunto.</p> : (
        <DataTable>
          <thead><tr><th>Participante</th><th>{scope === 'adjudicated' ? 'Adjudicador' : 'Evaluador'}</th><th className="num">Locomoción (46)</th><th className="num">Pelota (54)</th><th className="num">Total (100)</th><th className="num">No observables</th>{scope === 'historical' && <th>Por qué no es vigente</th>}</tr></thead>
          <tbody>{participantRows(rows, { exported_at: '' }).map((r) => <tr key={r.record_id}><td>{r.video_id}{Number(r.case_version) > 1 && <small> · versión {r.case_version}</small>}</td><td>{r.record_type === 'adjudication' && scope === 'historical' ? `Adjudicada por ${r.evaluator_id}` : r.evaluator_id}{Number(r.evaluation_revision) > 1 && <small> · revisión {r.evaluation_revision}</small>}</td>{(['locomotor_score', 'ball_skills_score', 'total_score'] as const).map((k) => <td key={k} className="num">{r[k] === 'NA' ? 'No computable' : r[k]}</td>)}<td className="num">{r.decisions_not_observable}</td>{scope === 'historical' && <td>{REASON_NOT_CURRENT[r.not_current_reason as NotCurrentReason]}</td>}</tr>)}</tbody>
        </DataTable>
      )}
      {scope === 'current' && pairs.length > 0 && (
        <>
          <h2>Acuerdo por habilidad</h2>
          <p className="hint">Exploratorio, para orientar la capacitación. Las casillas de un mismo participante no son independientes, así que no hay un kappa global: haga el análisis definitivo en R o Python con el CSV de pares.</p>
          <DataTable compact>
            <thead><tr><th>Habilidad</th><th className="num">Pares 1/0</th><th className="num">Excluidos</th><th>Acuerdo</th><th className="num">Kappa</th></tr></thead>
            <tbody>{getCatalog(campaign.catalog_version).skills.map((skill) => {
              const r = agreement(pairs.filter((p) => p.action === skill.id).map(binary))
              return <tr key={skill.id}><td>{skill.name_es}</td><td className="num">{r.n}</td><td className="num">{r.excluded}</td><td>{r.percent !== null && <span className="bar" aria-hidden="true"><i style={{ width: `${r.percent * 100}%` }} /></span>}{pct(r.percent)}</td><td className="num">{dec(r.kappa)}</td></tr>
            })}</tbody>
          </DataTable>
        </>
      )}
      <section className="panel" aria-label="Exportación">
        <div className="panel-head"><div><h3>Exportar por separado</h3><p>Conjunto «{SCOPES[scope]}». El ZIP de arriba reúne los tres conjuntos con su manifiesto y sus huellas.</p></div></div>
        <div className="actions left">
          <button type="button" disabled={rows.length === 0 || action.busy} onClick={save(`criterios_${SUFFIX[scope]}.csv`, (s, x) => toCsv(criterionRows(selected(s), x)))}>CSV por criterio</button>
          <button type="button" disabled={rows.length === 0 || action.busy} onClick={save(`habilidades_${SUFFIX[scope]}.csv`, (s, x) => toCsv(skillRows(selected(s), x)))}>CSV por habilidad</button>
          <button type="button" disabled={rows.length === 0 || action.busy} onClick={save(`participantes_${SUFFIX[scope]}.csv`, (s, x) => toCsv(participantRows(selected(s), x)))}>CSV por participante</button>
          {scope === 'current' && <button type="button" disabled={pairs.length === 0 || action.busy} onClick={save('pares_vigentes.csv', (s) => toCsv(pairRows(recordsFrom(s))))}>CSV de pares de evaluadores</button>}
          <button type="button" disabled={rows.length === 0 || action.busy} onClick={save(`${SUFFIX[scope]}.json`, (s, x) => toJson(selected(s), x), 'application/json')}>JSON completo</button>
          <button type="button" disabled={action.busy} onClick={save('asignaciones.csv', (s, x) => toCsv(assignmentRows(s, x)))}>CSV de asignaciones e incidencias</button>
        </div>
      </section>
    </>
  )
}
