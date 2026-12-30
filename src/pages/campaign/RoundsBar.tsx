import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Campaign } from '../../domain/model.ts'
import { ROUND_KIND_LABEL, type RoundKind } from '../../domain/distribution/types.ts'
import { createRound, listCampaigns } from '../../services/campaigns.ts'
import { useProfile } from '../../state/session.ts'
import { useAction, useAsync } from '../../state/useAsync.ts'
import { Dialog } from '../../ui/Dialog.tsx'

/** Rondas del estudio: la principal y las independientes (piloto, capacitación). */
export function RoundsBar({ campaign }: { campaign: Campaign }) {
  const profile = useProfile()
  const primary = campaign.round_of ?? campaign.campaign_id
  const state = useAsync(useCallback(async () => (await listCampaigns()).filter((c) => c.campaign_id === primary || c.round_of === primary), [primary]))
  const [adding, setAdding] = useState(false)
  const rounds = state.data ?? []
  if (rounds.length <= 1 && profile.role !== 'admin') return null
  const label = (c: Campaign) => (c.round_of ? `${c.round_label} · ${ROUND_KIND_LABEL[c.round_kind ?? 'definitive']}` : 'Principal')
  return (
    <div className="rounds">
      <span className="hint">Ronda</span>
      <div className="chips" role="group" aria-label="Rondas del estudio">
        {rounds.map((c) => <Link key={c.campaign_id} className="button" aria-current={c.campaign_id === campaign.campaign_id ? 'page' : undefined} to={`/estudios/${c.campaign_id}`}>{label(c)}</Link>)}
      </div>
      {profile.role === 'admin' && !campaign.round_of && <button type="button" onClick={() => setAdding(true)}>Crear ronda independiente</button>}
      {adding && rounds[0] && <NewRound parent={rounds.find((c) => c.campaign_id === primary)!} onClose={() => setAdding(false)} />}
    </div>
  )
}

function NewRound({ parent, onClose }: { parent: Campaign; onClose: () => void }) {
  const profile = useProfile()
  const navigate = useNavigate()
  const action = useAction()
  const [form, setForm] = useState({ suffix: 'PILOTO', label: 'Piloto', kind: 'pilot' as RoundKind })
  return (
    <Dialog title={`Crear ronda independiente de ${parent.campaign_id}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void action.run(async () => { const id = await createRound(profile, parent, form); onClose(); navigate(`/estudios/${id}?ver=casos`) }) }}>
        <p>Use una ronda cuando las evaluaciones deban mantenerse separadas de la evaluación definitiva, aunque se trate del mismo video y del mismo evaluador (por ejemplo, un piloto). Cada ronda tiene sus propios participantes, lotes, evaluaciones y resultados.</p>
        <label className="field">Tipo<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as RoundKind })}>{(Object.keys(ROUND_KIND_LABEL) as RoundKind[]).map((k) => <option key={k} value={k}>{ROUND_KIND_LABEL[k]}</option>)}</select></label>
        <label className="field">Nombre<input required maxLength={60} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></label>
        <label className="field">Código (se añade al del estudio: {parent.campaign_id}-{form.suffix.toUpperCase() || '…'})<input required maxLength={20} value={form.suffix} onChange={(e) => setForm({ ...form, suffix: e.target.value.replace(/[^A-Za-z0-9-]/g, '') })} /></label>
        {action.error && <p role="alert">{action.error}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancelar</button><button className="primary" disabled={action.busy}>Crear ronda</button></div>
      </form>
    </Dialog>
  )
}
