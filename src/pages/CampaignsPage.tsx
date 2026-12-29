import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Campaign, SelectionMode } from '../domain/model.ts'
import { listCampaignAssignments } from '../services/assignments.ts'
import { createCampaign, listCampaigns } from '../services/campaigns.ts'
import { listCases } from '../services/cases.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { Badge } from '../ui/Badge.tsx'
import { DataTable } from '../ui/DataTable.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { EmptyState } from '../ui/EmptyState.tsx'
import { formatDate } from '../ui/format.ts'

const STEPS: [string, string][] = [
  ['Registrar participantes', 'Desde una carpeta local con cada MP4 y su CSV.'],
  ['Preparar', 'Elegir los intentos adicionales y anotar la lateralidad que conste.'],
  ['Asignar', 'Dos o más evaluadores independientes por participante.'],
  ['Comparar y exportar', 'Adjudicar las discrepancias y descargar los resultados.'],
]

export function CampaignsPage() {
  const profile = useProfile()
  const manages = profile.role !== 'adjudicator'
  const state = useAsync(listCampaigns)
  const [adding, setAdding] = useState(false)
  const create = <button type="button" className="primary" onClick={() => setAdding(true)}>Crear campaña</button>
  return (
    <main className="page">
      <div className="page-head">
        <div><h1>{manages ? 'Campañas' : 'Adjudicación'}</h1><p>{manages ? 'Cada campaña reúne participantes, evaluadores y resultados.' : 'Elija la campaña cuyas discrepancias va a resolver.'}</p></div>
        {manages && state.data !== null && state.data.length > 0 && create}
      </div>
      <Async state={state}>{(rows) => rows.length === 0 ? (
        <EmptyState title="Todavía no hay campañas" action={manages && create} steps={manages ? STEPS : undefined}>
          {manages ? 'Cree la primera para registrar participantes desde una carpeta local y asignarlos a sus evaluadores. Los videos nunca salen de su equipo.' : 'Cuando un supervisor cree una campaña, aparecerá aquí.'}
        </EmptyState>
      ) : (
        <DataTable>
          <thead><tr><th>Código</th><th>Campaña</th><th>Estado</th><th className="num">Participantes</th><th className="num">Evaluadores</th><th>Evaluaciones enviadas</th><th>Última actividad</th><th /></tr></thead>
          <tbody>{rows.map((c) => <CampaignRow key={c.campaign_id} value={c} />)}</tbody>
        </DataTable>
      )}</Async>
      {adding && <NewCampaign onClose={() => setAdding(false)} onDone={() => { setAdding(false); void state.reload() }} />}
    </main>
  )
}

/** Cada fila carga su avance por separado: la lista aparece de inmediato. */
function CampaignRow({ value: c }: { value: Campaign }) {
  const id = c.campaign_id
  const { data, error } = useAsync(useCallback(async () => {
    const [cases, assignments] = await Promise.all([listCases(id), listCampaignAssignments(id)])
    const active = new Set(cases.filter((x) => x.status === 'active').map((x) => x.case_id))
    const own = assignments.filter((a) => a.status !== 'withdrawn' && active.has(a.case_id))
    const time = (x: unknown) => (x as { toMillis(): number }).toMillis()
    const last = [...own].sort((a, b) => time(b.updated_at) - time(a.updated_at))[0]
    return { participants: active.size, raters: new Set(own.map((a) => a.rater_uid)).size, total: own.length, submitted: own.filter((a) => a.status === 'submitted').length, last: last?.updated_at }
  }, [id]))
  const wait = error ? 'No disponible' : '…'
  return (
    <tr>
      <td><Link to={`/campanas/${id}`}>{id}</Link></td>
      <td><b>{c.name}</b><br /><small>{c.project} · intentos: {c.selection_mode === 'supervisor' ? 'elige un supervisor' : 'elige el primer evaluador'}</small></td>
      <td><Badge tone={c.status === 'active' ? 'progress' : 'pending'}>{c.status === 'active' ? 'Activa' : 'Cerrada'}</Badge></td>
      <td className="num">{data?.participants ?? wait}</td><td className="num">{data?.raters ?? wait}</td>
      <td>{!data ? wait : data.total === 0 ? <span className="muted">Sin asignaciones</span> : <span className="meter"><span>{data.submitted} de {data.total} · faltan {data.total - data.submitted}</span><progress max={data.total} value={data.submitted} aria-label={`Avance de ${id}`} /></span>}</td>
      <td>{data?.last ? formatDate(data.last) : <span className="muted">Creada {formatDate(c.created_at)}</span>}</td>
      <td className="right"><Link className="button primary" to={`/campanas/${id}`} aria-label="Abrir la campaña de esta fila">Abrir</Link></td>
    </tr>
  )
}

function NewCampaign({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const profile = useProfile()
  const action = useAction()
  const [form, setForm] = useState({ campaign_id: '', project: 'DIANA', name: '', selection_mode: 'supervisor' as SelectionMode })
  return (
    <Dialog title="Crear campaña" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void action.run(() => createCampaign(profile, form)).then((ok) => { if (ok) onDone() }) }}>
        <label className="field">Código<input required maxLength={40} placeholder="CAMP01" value={form.campaign_id} onChange={(e) => setForm({ ...form, campaign_id: e.target.value.trim() })} /></label>
        <label className="field">Nombre<input required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field">Proyecto<input required maxLength={80} value={form.project} onChange={(e) => setForm({ ...form, project: e.target.value })} /></label>
        <fieldset>
          <legend>Si hay repeticiones adicionales, ¿quién elige los dos intentos?</legend>
          <label className="check"><input type="radio" name="mode" checked={form.selection_mode === 'supervisor'} onChange={() => setForm({ ...form, selection_mode: 'supervisor' })} /> Un supervisor, antes de evaluar (recomendado)</label>
          <label className="check"><input type="radio" name="mode" checked={form.selection_mode === 'rater'} onChange={() => setForm({ ...form, selection_mode: 'rater' })} /> El primer evaluador asignado, antes de puntuar</label>
          <p className="hint">En ambos casos la pareja queda fija y es la misma para todos los evaluadores.</p>
        </fieldset>
        {action.error && <p role="alert">{action.error}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancelar</button><button className="primary" disabled={action.busy}>Crear campaña</button></div>
      </form>
    </Dialog>
  )
}
