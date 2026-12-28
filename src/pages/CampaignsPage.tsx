import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { SelectionMode } from '../domain/model.ts'
import { createCampaign, listCampaigns } from '../services/campaigns.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { Dialog } from '../ui/Dialog.tsx'

export function CampaignsPage() {
  const profile = useProfile()
  const manages = profile.role !== 'adjudicator'
  const state = useAsync(listCampaigns)
  const [adding, setAdding] = useState(false)
  return (
    <main className="page">
      <div className="page-head"><h1>{manages ? 'Campañas' : 'Adjudicación'}</h1>{manages && <button type="button" className="primary" onClick={() => setAdding(true)}>Crear campaña</button>}</div>
      <Async state={state}>{(rows) => rows.length === 0 ? <div className="notice"><strong>Todavía no hay campañas</strong>{manages && <p>Cree una para registrar participantes desde una carpeta local y asignarlos.</p>}</div> : (
        <table className="data">
          <thead><tr><th>Código</th><th>Nombre</th><th>Proyecto</th><th>Elección de intentos</th><th>Estado</th></tr></thead>
          <tbody>{rows.map((c) => <tr key={c.campaign_id}><td><Link to={`/campanas/${c.campaign_id}`}><b>{c.campaign_id}</b></Link></td><td>{c.name}</td><td>{c.project}</td><td>{c.selection_mode === 'supervisor' ? 'Supervisor' : 'Primer evaluador'}</td><td>{c.status === 'active' ? 'Activa' : 'Cerrada'}</td></tr>)}</tbody>
        </table>
      )}</Async>
      {adding && <NewCampaign onClose={() => setAdding(false)} onDone={() => { setAdding(false); void state.reload() }} />}
    </main>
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
