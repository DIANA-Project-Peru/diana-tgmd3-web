import { useCallback, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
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
  ['Comparar y exportar', 'Revisar las discrepancias y descargar los resultados.'],
]

export function CampaignsPage({ home = false }: { home?: boolean }) {
  const profile = useProfile()
  const manages = profile.role !== 'adjudicator'
  const state = useAsync(useCallback(async () => {
    const rows = await listCampaigns()
    if (!home || !manages || rows.length) return rows
    // El ID fijo evita duplicados entre dos pestañas del primer administrador.
    try {
      await createCampaign(profile, { campaign_id: 'DIANA', project: 'DIANA', name: 'Evaluación TGMD-3', selection_mode: 'supervisor' })
    } catch (error) {
      const existing = await listCampaigns()
      if (existing.length) return existing
      throw error
    }
    return listCampaigns()
  }, [home, manages, profile]))
  const [adding, setAdding] = useState(false)
  // Las rondas (piloto, capacitación) se abren desde su estudio.
  const studies = state.data?.filter((c) => !c.round_of)
  const active = studies?.filter(c => c.status === 'active')
  const target = active?.length === 1 ? active[0] : studies?.length === 1 ? studies[0] : null
  if (home && target) return <Navigate replace to={`/estudios/${target.campaign_id}`} />
  const create = <button type="button" className="primary" onClick={() => setAdding(true)}>Crear estudio</button>
  return (
    <main className="page">
      <div className="page-head">
        <div><h1>{manages ? 'Estudios' : 'Revisiones'}</h1><p>{manages ? 'Cada estudio reúne participantes, evaluadores y resultados.' : 'Elija el estudio cuyas discrepancias va a resolver.'}</p></div>
        {manages && studies !== undefined && studies.length > 0 && create}
      </div>
      <Async state={state}>{(all) => { const rows = all.filter((c) => !c.round_of); return rows.length === 0 ? (
        <EmptyState title="Todavía no hay estudios" action={manages && create} steps={manages ? STEPS : undefined}>
          {manages ? 'Cree el primero para registrar participantes desde una carpeta local y asignarlos a sus evaluadores. Los videos nunca salen de su equipo.' : 'Cuando un administrador cree un estudio, aparecerá aquí.'}
        </EmptyState>
      ) : (
        <DataTable>
          <thead><tr><th>Código</th><th>Estudio</th><th>Estado</th><th className="num">Participantes</th><th className="num">Evaluadores</th><th>Evaluaciones enviadas</th><th>Última actividad</th><th /></tr></thead>
          <tbody>{rows.map((c) => <CampaignRow key={c.campaign_id} value={c} rounds={all.filter((r) => r.round_of === c.campaign_id).length} />)}</tbody>
        </DataTable>
      ) }}</Async>
      {adding && <NewCampaign onClose={() => setAdding(false)} onDone={() => { setAdding(false); void state.reload() }} />}
    </main>
  )
}

/** Cada fila carga su avance por separado: la lista aparece de inmediato. */
function CampaignRow({ value: c, rounds }: { value: Campaign; rounds: number }) {
  const id = c.campaign_id
  const reviewing = useProfile().role === 'adjudicator'
  const path = reviewing ? `/estudios/${id}` : `/estudios/${id}?ver=casos`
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
      <td><Link to={path}>{id}</Link></td>
      <td><b>{c.name}</b><br /><small>{c.project}{rounds > 0 && ` · ${rounds} ${rounds === 1 ? 'ronda adicional' : 'rondas adicionales'}`} · intentos: {c.selection_mode === 'supervisor' ? 'elige un administrador' : 'elige el primer evaluador'}</small></td>
      <td><Badge tone={c.status === 'active' ? 'progress' : 'pending'}>{c.status === 'active' ? 'Activo' : 'Cerrado'}</Badge></td>
      <td className="num">{data?.participants ?? wait}</td><td className="num">{data?.raters ?? wait}</td>
      <td>{!data ? wait : data.total === 0 ? <span className="muted">Sin asignaciones</span> : <span className="meter"><span>{data.submitted} de {data.total} · faltan {data.total - data.submitted}</span><progress max={data.total} value={data.submitted} aria-label={`Avance de ${id}`} /></span>}</td>
      <td>{data?.last ? formatDate(data.last) : <span className="muted">Creado {formatDate(c.created_at)}</span>}</td>
      <td className="right"><Link className="button primary" to={path} aria-label="Abrir el estudio de esta fila">Abrir</Link></td>
    </tr>
  )
}

function NewCampaign({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const profile = useProfile()
  const action = useAction()
  const [form, setForm] = useState({ campaign_id: '', project: 'DIANA', name: '', selection_mode: 'supervisor' as SelectionMode })
  return (
    <Dialog title="Crear estudio" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void action.run(() => createCampaign(profile, form)).then((ok) => { if (ok) onDone() }) }}>
        <label className="field">Código<input required maxLength={40} placeholder="CAMP01" value={form.campaign_id} onChange={(e) => setForm({ ...form, campaign_id: e.target.value.trim() })} /></label>
        <label className="field">Nombre<input required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field">Proyecto<input required maxLength={80} value={form.project} onChange={(e) => setForm({ ...form, project: e.target.value })} /></label>
        <fieldset>
          <legend>Si hay repeticiones adicionales, ¿quién elige los dos intentos?</legend>
          <label className="check"><input type="radio" name="mode" checked={form.selection_mode === 'supervisor'} onChange={() => setForm({ ...form, selection_mode: 'supervisor' })} /> Un administrador, antes de evaluar (recomendado)</label>
          <label className="check"><input type="radio" name="mode" checked={form.selection_mode === 'rater'} onChange={() => setForm({ ...form, selection_mode: 'rater' })} /> El primer evaluador asignado, antes de puntuar</label>
          <p className="hint">En ambos casos la pareja queda fija y es la misma para todos los evaluadores.</p>
        </fieldset>
        {action.error && <p role="alert">{action.error}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancelar</button><button className="primary" disabled={action.busy}>Crear estudio</button></div>
      </form>
    </Dialog>
  )
}
