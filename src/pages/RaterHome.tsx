import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Assignment, Case } from '../domain/model.ts'
import type { Delivery } from '../domain/distribution/types.ts'
import { DownloadPanel, type DownloadRow } from '../drive/DownloadPanel.tsx'
import { useDrive } from '../drive/driveContext.ts'
import { formatBytes } from '../drive/downloads.ts'
import { localState } from '../drive/localState.ts'
import { listMyAssignments } from '../services/assignments.ts'
import { getCase } from '../services/cases.ts'
import { useLocalFiles } from '../state/localFiles.ts'
import { useProfile } from '../state/session.ts'
import { useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { Badge, StatusBadge } from '../ui/Badge.tsx'
import { DataTable } from '../ui/DataTable.tsx'
import { EmptyState } from '../ui/EmptyState.tsx'
import { FolderBar } from '../ui/FolderBar.tsx'
import { Metrics } from '../ui/Metrics.tsx'
import { SearchField } from '../ui/SearchField.tsx'
import { ReleaseNotice } from './ReleaseNotice.tsx'

const FILTERS = {
  all: ['Todas', () => true],
  pending: ['Por hacer', (a) => a.status !== 'submitted'],
  in_progress: ['En progreso', (a) => a.status === 'in_progress'],
  submitted: ['Enviadas', (a) => a.status === 'submitted'],
} satisfies Record<string, [string, (a: Assignment) => boolean]>
type Filter = keyof typeof FILTERS

/** Lo que está en curso primero; después, lo pendiente en orden de código. */
const PRIORITY: Record<Assignment['status'], number> = { in_progress: 0, reopened: 1, assigned: 2, submitted: 3, withdrawn: 4 }

export function RaterHome({ delivery }: { delivery?: Delivery }) {
  const { uid } = useProfile()
  const state = useAsync(useCallback(async () => {
    const own = await listMyAssignments(uid)
    // Las asignaciones anteriores a la cuarta iteración no guardan el tamaño: se lee su caso.
    const missing = own.filter((a) => a.video_size === undefined && a.status !== 'withdrawn')
    const cases = new Map<string, Case | null>()
    for (let i = 0; i < missing.length; i += 10) {
      await Promise.all(missing.slice(i, i + 10).map(async (a) => { cases.set(a.case_id, await getCase(a.case_id).catch(() => null)) }))
    }
    return own.map((a) => (a.video_size === undefined ? { ...a, video_size: cases.get(a.case_id)?.video_size ?? 0 } : a))
  }, [uid]))
  const files = useLocalFiles()
  const drive = useDrive()
  const [filter, setFilter] = useState<Filter>('pending')
  const [search, setSearch] = useState('')
  const [campaign, setCampaign] = useState(delivery?.campaign_id ?? '')
  const [lot, setLot] = useState(delivery?.lot_id ?? '')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const valid = useMemo(() => (state.data ?? []).filter((a) => a.status !== 'withdrawn')
    .filter((a) => !delivery || (a.campaign_id === delivery.campaign_id && (!delivery.lot_id || a.lot_id === delivery.lot_id))), [state.data, delivery])
  const pending = valid.filter(FILTERS.pending[1])
  const local = (a: Assignment) => localState(files, a, drive.queue.get(a.case_id))
  const next = pending.find((a) => a.status === 'in_progress') ?? pending.find((a) => ['verified', 'present'].includes(local(a).kind))
  const campaigns = [...new Set(valid.map((a) => a.campaign_id))].sort()
  const lots = [...new Set(valid.filter((a) => !campaign || a.campaign_id === campaign).map((a) => a.lot_id).filter((l): l is string => Boolean(l)))].sort()
  const scoped = valid.filter((a) => (!campaign || a.campaign_id === campaign) && (!lot || a.lot_id === lot))
  const downloads: DownloadRow[] = [...scoped].sort((a, b) => PRIORITY[a.status] - PRIORITY[b.status] || a.video_id.localeCompare(b.video_id, 'es', { numeric: true }))
    .map((a) => ({ case_id: a.case_id, video_id: a.video_id, size: a.video_size ?? 0, video_sha256: a.video_sha256, csv_sha256: a.csv_sha256, pending: a.status !== 'submitted' }))

  return (
    <main className="page">
      <div className="page-head">
        <div><h1>Mis evaluaciones</h1>{delivery && <p>Entrega personal{delivery.lot_name ? `: ${delivery.lot_name}` : ''} · {delivery.campaign_id}</p>}</div>
        {next && <Link className="button primary" to={`/evaluar/${next.assignment_id}`}>{next.status === 'in_progress' ? `Continuar con ${next.video_id}` : `Empezar con ${next.video_id}`}</Link>}
      </div>
      {state.data && <Metrics items={[
        ['Asignadas', valid.length],
        ['Completadas', valid.length - pending.length],
        ['Pendientes', pending.length],
        ['En progreso', valid.filter(FILTERS.in_progress[1]).length],
        ['Con archivos locales', valid.filter((a) => ['verified', 'present'].includes(local(a).kind)).length],
      ]} />}
      {state.data && <ReleaseNotice assignments={state.data} />}
      {state.data && valid.length > 0 && <DownloadPanel rows={downloads} selected={selected} onSelected={setSelected} />}
      {state.data && valid.length > 0 && (drive.status?.configured && files.folder
        ? <details className="block"><summary>Otra forma: abrir una carpeta que ya tiene los archivos</summary><FolderBar /></details>
        : <FolderBar />)}
      <Async state={state}>{() => {
        if (valid.length === 0) return <EmptyState title={delivery ? 'Esta entrega no tiene participantes pendientes' : 'Todavía no tiene evaluaciones asignadas'} action={<button type="button" onClick={() => void state.reload()}>Actualizar</button>}>Cuando un administrador le asigne participantes, aparecerán aquí.</EmptyState>
        const matching = scoped.filter((a) => a.video_id.toLowerCase().includes(search.trim().toLowerCase()))
        const rows = matching.filter(FILTERS[filter][1])
        const toggle = (id: string, on: boolean) => { const s = new Set(selected); if (on) s.add(id); else s.delete(id); setSelected(s) }
        return (
          <>
            <div className="filters">
              <div className="field grow">Participante<SearchField label="Buscar participante" value={search} onChange={setSearch} /></div>
              {campaigns.length > 1 && <label className="field">Estudio<select value={campaign} onChange={(e) => { setCampaign(e.target.value); setLot('') }}><option value="">Todos los estudios</option>{campaigns.map((c) => <option key={c}>{c}</option>)}</select></label>}
              {lots.length > 0 && <label className="field">Lote<select value={lot} onChange={(e) => setLot(e.target.value)}><option value="">Todos los lotes</option>{lots.map((l) => <option key={l}>{l}</option>)}</select></label>}
              <button type="button" onClick={() => void state.reload()}>Actualizar</button>
            </div>
            <div className="chips" role="group" aria-label="Mostrar">
              {(Object.keys(FILTERS) as Filter[]).map((k) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{FILTERS[k][0]} ({matching.filter(FILTERS[k][1]).length})</button>)}
            </div>
            <DataTable>
              <thead><tr><th><span className="sr">Seleccionar</span></th><th>Participante</th><th>Lote</th><th className="num">Tamaño</th><th>Archivo local</th><th>Evaluación</th><th /></tr></thead>
              <tbody>{rows.map((a) => {
                const s = local(a)
                const job = drive.queue.get(a.case_id)
                const busy = s.kind === 'busy'
                return (
                  <tr key={a.assignment_id}>
                    <td><input type="checkbox" aria-label={`Seleccionar ${a.video_id}`} checked={selected.has(a.case_id)} onChange={(e) => toggle(a.case_id, e.target.checked)} /></td>
                    <td><b>{a.video_id}</b>{campaigns.length > 1 && <><br /><small>{a.campaign_id}</small></>}</td>
                    <td>{a.lot_id ?? <span className="muted">—</span>}</td>
                    <td className="num">{a.video_size ? formatBytes(a.video_size) : '—'}</td>
                    <td><Badge tone={s.tone}>{s.label}</Badge>{(busy || s.kind === 'error' || s.kind === 'conflict') && <><br /><small className={s.kind === 'busy' ? 'muted' : 'tone bad'}>{s.detail}</small></>}
                      {job?.phase === 'downloading' && <progress className="full" max={Math.max(1, job.total)} value={job.bytes} aria-label={`Descarga de ${a.video_id}`} />}</td>
                    <td><StatusBadge status={a.status} />{a.status !== 'assigned' && <><br /><small>{a.decided} de {a.required} decisiones</small></>}{a.status === 'reopened' && <><br /><small>{a.reopen_reason}</small></>}{a.incident && <><br /><small>Incidencia informada</small></>}</td>
                    <td className="right">
                      {busy && <button type="button" onClick={() => drive.queue.cancel(a.case_id)}>Cancelar</button>}
                      {s.kind === 'conflict' && <button type="button" className="danger" onClick={() => { if (window.confirm(`Se reemplazará el archivo distinto de ${a.video_id} por el registrado. ¿Continuar?`)) drive.queue.enqueue([{ case_id: a.case_id, video_id: a.video_id, size: a.video_size ?? 0 }], { replace: true }) }}>Reemplazar</button>}
                      {!busy && ['absent', 'partial', 'error'].includes(s.kind) && a.status !== 'submitted' && drive.status?.email && files.folder && files.access === 'granted' && <button type="button" onClick={() => void drive.authorize().then(() => drive.queue.enqueue([{ case_id: a.case_id, video_id: a.video_id, size: a.video_size ?? 0 }]))}>{s.kind === 'error' ? 'Reintentar' : 'Descargar'}</button>}
                      <Link className={`button${a.status === 'submitted' ? '' : ' primary'}`} to={`/evaluar/${a.assignment_id}`}>{a.status === 'submitted' ? 'Consultar' : a.status === 'in_progress' ? 'Continuar' : 'Evaluar'}</Link>
                    </td>
                  </tr>
                )
              })}{rows.length === 0 && <tr><td colSpan={7} className="muted">No hay participantes en esta lista.</td></tr>}</tbody>
            </DataTable>
            <p className="hint">El progreso cuenta decisiones registradas, no puntajes. «No comprobado» significa que todavía no se abrió la carpeta en este equipo; no que falte el archivo.</p>
          </>
        )
      }}</Async>
    </main>
  )
}
