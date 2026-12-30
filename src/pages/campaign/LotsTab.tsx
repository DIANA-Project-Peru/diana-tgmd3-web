import { useCallback, useMemo, useState } from 'react'
import type { Roster, UserProfile } from '../../domain/model.ts'
import { METHOD_LABEL, planDistribution, type DistributionMethod, type DistributionPlan } from '../../domain/distribution/plan.ts'
import type { Lot, LotStatus } from '../../domain/distribution/types.ts'
import { formatBytes } from '../../drive/downloads.ts'
import { applyDistribution, type ApplyProgress } from '../../services/distribution.ts'
import { createLot, listLots, nextLotId, removeFromLot, renameLot, setLotStatus } from '../../services/lots.ts'
import { listRosters } from '../../services/rosters.ts'
import { listUsers } from '../../services/users.ts'
import { useProfile } from '../../state/session.ts'
import { useAction, useAsync } from '../../state/useAsync.ts'
import { Async } from '../../ui/Async.tsx'
import { Badge } from '../../ui/Badge.tsx'
import { DataTable } from '../../ui/DataTable.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Metrics } from '../../ui/Metrics.tsx'
import type { CampaignData } from '../CampaignPage.tsx'

const STATUS: Record<LotStatus, [string, 'progress' | 'pending' | 'wait']> = { open: ['Abierto', 'progress'], closed: ['Cerrado', 'wait'], archived: ['Archivado', 'pending'] }

export function LotsTab({ data, reload, notify }: { data: CampaignData; reload: () => Promise<void>; notify: (t: string) => void }) {
  const id = data.campaign.campaign_id
  const state = useAsync(useCallback(async () => {
    const [lots, users, rosters] = await Promise.all([listLots(id), listUsers(), listRosters(id)])
    return { lots, raters: users.filter((u) => u.role === 'rater' && u.status === 'active'), rosters }
  }, [id]))
  const profile = useProfile()
  const action = useAction()
  const [creating, setCreating] = useState(false)
  const [distributing, setDistributing] = useState<Lot | null | 'none'>(null)
  const [renaming, setRenaming] = useState<Lot | null>(null)
  const refresh = async () => { await Promise.all([state.reload(), reload()]) }
  return (
    <Async state={state}>{({ lots, raters, rosters }) => {
      const live = data.assignments.filter((a) => a.status !== 'withdrawn')
      return (
        <>
          <section className="panel">
            <div className="panel-head">
              <div><h2>Lotes de distribución</h2><p>Un lote es una entrega de participantes. Un participante puede estar en varios lotes; eso no duplica sus evaluaciones.</p></div>
              <div className="actions">
                <button type="button" onClick={() => setDistributing('none')} disabled={data.campaign.status !== 'active'}>Distribuir sin lote</button>
                <button type="button" className="primary" onClick={() => setCreating(true)} disabled={data.campaign.status !== 'active'}>Crear lote</button>
              </div>
            </div>
            {action.error && <p role="alert">{action.error}</p>}
            {lots.length === 0 ? <p className="muted">Todavía no hay lotes. Cree el primero para organizar la entrega de participantes.</p> : (
              <DataTable>
                <thead><tr><th>Lote</th><th>Estado</th><th className="num">Participantes</th><th className="num">Asignaciones</th><th>Avance</th><th className="num">Tamaño</th><th /></tr></thead>
                <tbody>{lots.map((l) => {
                  const own = live.filter((a) => a.lot_id === l.lot_id)
                  const sent = own.filter((a) => a.status === 'submitted').length
                  const size = data.cases.filter((c) => l.video_ids.includes(c.video_id) && c.status === 'active').reduce((a, c) => a + c.video_size, 0)
                  const [label, tone] = STATUS[l.status]
                  const busy = new Set(own.filter((a) => a.status !== 'submitted').map((a) => a.video_id))
                  const loose = l.video_ids.filter((v) => !own.some((a) => a.video_id === v))
                  return (
                    <tr key={l.lot_id}>
                      <td><b>{l.lot_id}</b> · {l.name}</td>
                      <td><Badge tone={tone}>{label}</Badge></td>
                      <td className="num">{l.video_ids.length}</td>
                      <td className="num">{own.length}</td>
                      <td><span className="meter"><span>{sent} de {own.length} enviadas</span><progress max={Math.max(1, own.length)} value={sent} aria-label={`Avance del lote ${l.lot_id}`} /></span></td>
                      <td className="num">{formatBytes(size)}</td>
                      <td className="right actions">
                        {l.status === 'open' && <button type="button" className="primary" onClick={() => setDistributing(l)}>Distribuir</button>}
                        <button type="button" onClick={() => setRenaming(l)}>Renombrar</button>
                        {loose.length > 0 && <button type="button" disabled={action.busy} onClick={() => { if (window.confirm(`Se quitarán del lote ${loose.length} participantes sin asignaciones de este lote. ¿Continuar?`)) void action.run(async () => { await removeFromLot(l, loose, busy); await refresh() }) }}>Quitar sin asignar ({loose.length})</button>}
                        {l.status === 'open' && <button type="button" onClick={() => void action.run(async () => { await setLotStatus(l, 'closed'); await refresh() })}>Cerrar</button>}
                        {l.status !== 'open' && <button type="button" onClick={() => void action.run(async () => { await setLotStatus(l, 'open'); await refresh() })}>Reabrir</button>}
                        {l.status === 'closed' && <button type="button" onClick={() => { if (window.confirm('Archivar oculta el lote de la distribución diaria. Sus asignaciones, evaluaciones y su historial se conservan. ¿Archivar?')) void action.run(async () => { await setLotStatus(l, 'archived'); await refresh() }) }}>Archivar</button>}
                      </td>
                    </tr>
                  )
                })}</tbody>
              </DataTable>
            )}
            <p className="hint">Cerrar un lote impide asignar más participantes con él; lo asignado sigue su curso. Nada se borra al cerrar ni al archivar.</p>
          </section>
          {creating && <NewLot lots={lots} onClose={() => setCreating(false)} onCreate={async (lotId, name) => { await createLot(profile, id, lotId, name); setCreating(false); notify(`Lote ${lotId} creado. Use «Distribuir» para asignar sus participantes.`); await refresh() }} />}
          {renaming && <NameDialog lot={renaming} onClose={() => setRenaming(null)} onSave={async (name) => { await renameLot(renaming, name); setRenaming(null); await refresh() }} />}
          {distributing && <Wizard data={data} lot={distributing === 'none' ? null : distributing} raters={raters} rosters={rosters} onClose={() => setDistributing(null)} onDone={async (p) => { setDistributing(null); notify(`Distribución confirmada: ${p.done - p.skipped} asignaciones nuevas${p.skipped ? `, ${p.skipped} ya existían y se omitieron` : ''}.`); await refresh() }} />}
        </>
      )
    }}</Async>
  )
}

function NewLot({ lots, onClose, onCreate }: { lots: Lot[]; onClose: () => void; onCreate: (id: string, name: string) => Promise<void> }) {
  const action = useAction()
  const [lotId, setLotId] = useState(nextLotId(lots))
  const [name, setName] = useState('')
  return (
    <Dialog title="Crear lote" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void action.run(() => onCreate(lotId.trim(), name)) }}>
        <label className="field">Código<input required maxLength={40} value={lotId} onChange={(e) => setLotId(e.target.value)} /></label>
        <label className="field">Nombre<input required maxLength={120} placeholder="Primera distribución" value={name} onChange={(e) => setName(e.target.value)} /></label>
        {action.error && <p role="alert">{action.error}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancelar</button><button className="primary" disabled={action.busy}>Crear lote</button></div>
      </form>
    </Dialog>
  )
}

function NameDialog({ lot, onClose, onSave }: { lot: Lot; onClose: () => void; onSave: (name: string) => Promise<void> }) {
  const action = useAction()
  const [name, setName] = useState(lot.name)
  return (
    <Dialog title={`Renombrar ${lot.lot_id}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void action.run(() => onSave(name)) }}>
        <label className="field">Nombre<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {action.error && <p role="alert">{action.error}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancelar</button><button className="primary" disabled={action.busy}>Guardar</button></div>
      </form>
    </Dialog>
  )
}

function Wizard({ data, lot, raters, rosters, onClose, onDone }: { data: CampaignData; lot: Lot | null; raters: UserProfile[]; rosters: Roster[]; onClose: () => void; onDone: (p: ApplyProgress) => Promise<void> }) {
  const profile = useProfile()
  const action = useAction()
  const active = data.cases.filter((c) => c.status === 'active')
  const [chosen, setChosen] = useState<Set<string>>(new Set(raters.slice(0, 2).map((r) => r.uid)))
  const [method, setMethod] = useState<DistributionMethod>('equal')
  const [perCase, setPerCase] = useState(1)
  const [sample, setSample] = useState('')
  const [seed, setSeed] = useState(`${data.campaign.campaign_id}-${lot?.lot_id ?? 'general'}`)
  const [onlyNew, setOnlyNew] = useState(true)
  const [countPending, setCountPending] = useState(true)
  const [onlyLot, setOnlyLot] = useState(lot !== null && lot.video_ids.length > 0)
  const [plan, setPlan] = useState<DistributionPlan | null>(null)
  const [progress, setProgress] = useState<ApplyProgress | null>(null)
  const pool = onlyLot && lot ? active.filter((c) => lot.video_ids.includes(c.video_id)) : active
  const undistributed = pool.filter((c) => !data.assignments.some((a) => a.case_id === c.case_id && a.status !== 'withdrawn')).length
  const team = raters.filter((r) => chosen.has(r.uid)).map((r) => ({ uid: r.uid, code: r.code }))
  const n = Number(sample)
  const options = useMemo(() => ({ method, perCase: method === 'same' ? team.length : perCase, seed, sample: sample.trim() && n > 0 ? n : null, onlyUndistributed: onlyNew, countPending }), [method, perCase, team.length, seed, sample, n, onlyNew, countPending])
  const preview = () => setPlan(planDistribution(pool, data.assignments.map((a) => ({ case_id: a.case_id, rater_uid: a.rater_uid, status: a.status, video_size: a.video_size })), team, options))
  const reset = () => { setPlan(null); setProgress(null) }
  // Diseño de cada caso: cuántos evaluadores vigentes tendrá después de distribuir.
  const designs = useMemo(() => {
    const out = new Map<string, 1 | 2 | 3>()
    if (!plan) return out
    for (const p of plan.pairs) {
      if (out.has(p.case_id)) continue
      const total = data.assignments.filter((a) => a.case_id === p.case_id && a.status !== 'withdrawn').length + plan.pairs.filter((x) => x.case_id === p.case_id).length
      out.set(p.case_id, Math.min(3, Math.max(1, total)) as 1 | 2 | 3)
    }
    return out
  }, [plan, data.assignments])
  const counts = [1, 2, 3].map((k) => [...designs.values()].filter((v) => v === k).length)
  const plannedDiffers = [...designs].some(([caseId, v]) => { const r = rosters.find((x) => x.case_id === caseId); return r?.planned !== undefined && r.planned !== v })
  return (
    <Dialog title={`Distribuir participantes${lot ? ` · ${lot.lot_id} ${lot.name}` : ''}`} onClose={onClose} wide>
      <Metrics items={[['Participantes disponibles', pool.length], ['Sin distribuir', undistributed], ['Evaluadores elegidos', team.length]]} />
      <div className="wizard">
        <fieldset onChange={reset}>
          <legend>Evaluadores</legend>
          {raters.length === 0 && <p className="hint">No hay evaluadores habilitados. Invítelos en «Usuarios».</p>}
          {raters.map((r) => {
            const pending = data.assignments.filter((a) => a.rater_uid === r.uid && ['assigned', 'in_progress', 'reopened'].includes(a.status)).length
            return <label key={r.uid} className="check"><input type="checkbox" checked={chosen.has(r.uid)} onChange={(e) => { const s = new Set(chosen); if (e.target.checked) s.add(r.uid); else s.delete(r.uid); setChosen(s) }} /> {r.code} · {r.display_name}{pending > 0 && <small className="muted"> · {pending} pendientes</small>}</label>
          })}
        </fieldset>
        <fieldset onChange={reset}>
          <legend>Método</legend>
          {(Object.keys(METHOD_LABEL) as DistributionMethod[]).map((m) => <label key={m} className="check"><input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} /> {METHOD_LABEL[m]}</label>)}
          {method !== 'same' && <label className="field">Evaluadores por participante<select value={perCase} onChange={(e) => setPerCase(Number(e.target.value))}><option value={1}>1 · revisión individual</option><option value={2}>2 · concordancia</option><option value={3}>3 · concordancia</option></select></label>}
          {method === 'same' && <p className="hint">Cada evaluador elegido recibe todos los participantes: {team.length >= 2 ? 'concordancia entre ellos' : 'revisión individual'}.</p>}
        </fieldset>
        <fieldset onChange={reset}>
          <legend>Opciones</legend>
          {lot && lot.video_ids.length > 0 && <label className="check"><input type="checkbox" checked={onlyLot} onChange={(e) => setOnlyLot(e.target.checked)} /> Solo los {lot.video_ids.length} participantes ya incluidos en el lote</label>}
          <label className="check"><input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} /> Solo participantes todavía no distribuidos</label>
          <label className="check"><input type="checkbox" checked={countPending} onChange={(e) => setCountPending(e.target.checked)} /> Tener en cuenta lo que cada evaluador tiene pendiente</label>
          <label className="field">Muestra aleatoria (por ejemplo, piloto)<input inputMode="numeric" placeholder="Todos" value={sample} onChange={(e) => setSample(e.target.value.replace(/\D/g, ''))} /></label>
          <label className="field">Semilla (la misma semilla repite la misma selección)<input value={seed} maxLength={60} onChange={(e) => setSeed(e.target.value)} /></label>
        </fieldset>
      </div>
      <div className="actions"><button type="button" className="primary" disabled={team.length === 0} onClick={preview}>Previsualizar distribución</button></div>
      {plan && (
        <>
          <h3>Previsualización · {plan.cases} participantes · {plan.pairs.length} asignaciones nuevas</h3>
          <DataTable compact>
            <thead><tr><th>Evaluador</th><th className="num">Participantes nuevos</th><th className="num">Peso estimado</th><th className="num">Pendientes antes</th><th className="num">Pendientes después</th></tr></thead>
            <tbody>{plan.raters.map((r) => <tr key={r.uid}><td>{r.code}</td><td className="num">{r.added}</td><td className="num">{formatBytes(r.bytes)}</td><td className="num">{r.pending_before}</td><td className="num">{r.pending_after}</td></tr>)}</tbody>
          </DataTable>
          {plan.skipped.length > 0 && <p className="hint">{plan.skipped.filter((s) => s.reason === 'already_distributed').length > 0 && `${plan.skipped.filter((s) => s.reason === 'already_distributed').length} ya estaban distribuidos. `}{plan.skipped.filter((s) => s.reason === 'already_assigned').length > 0 && `${plan.skipped.filter((s) => s.reason === 'already_assigned').length} ya tienen los evaluadores necesarios. `}{plan.skipped.filter((s) => s.reason === 'not_enough_raters').length > 0 && `${plan.skipped.filter((s) => s.reason === 'not_enough_raters').length} no tienen evaluadores libres suficientes.`}</p>}
          <p className="hint">Diseño de revisión resultante: {counts[0]} individuales, {counts[1] + counts[2]} de concordancia{counts[2] ? ` (${counts[2]} con tres evaluadores)` : ''}. Previsualizar no ha guardado nada.{plannedDiffers && ' Algunos participantes tenían otro diseño previsto: se actualizará.'} Si la muestra piloto debe ser independiente de la evaluación definitiva, créela en una ronda aparte.</p>
          {progress && <div className="transfer" role="status"><span>{progress.done} de {progress.total} · {progress.skipped} omitidas</span><progress max={Math.max(1, progress.total)} value={progress.done} aria-label="Avance de la distribución" /></div>}
          {action.error && <p role="alert">{action.error} Lo ya confirmado se conserva; puede volver a confirmar para completar el resto sin duplicados.</p>}
          <div className="actions"><button type="button" onClick={onClose}>Cancelar</button>
            <button type="button" className="primary" disabled={plan.pairs.length === 0 || action.busy} onClick={() => void action.run(async () => {
              const done = await applyDistribution(profile, data.campaign, active, plan.pairs, { lot, planned: designs, existing: data.assignments, onProgress: setProgress })
              await onDone(done)
            })}>{action.busy ? 'Confirmando…' : 'Confirmar distribución'}</button></div>
        </>
      )}
    </Dialog>
  )
}
