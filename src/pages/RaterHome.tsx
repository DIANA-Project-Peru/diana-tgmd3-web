import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Assignment } from '../domain/model.ts'
import { listMyAssignments } from '../services/assignments.ts'
import { useLocalFiles } from '../state/localFiles.ts'
import { useProfile } from '../state/session.ts'
import { useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { Badge, StatusBadge, type Tone } from '../ui/Badge.tsx'
import { DataTable } from '../ui/DataTable.tsx'
import { EmptyState } from '../ui/EmptyState.tsx'
import { Metrics } from '../ui/Metrics.tsx'
import { FolderBar } from '../ui/FolderBar.tsx'
import { SearchField } from '../ui/SearchField.tsx'

const FILTERS = {
  all: ['Todas', () => true],
  pending: ['Por hacer', (a) => a.status !== 'submitted'],
  in_progress: ['En progreso', (a) => a.status === 'in_progress'],
  submitted: ['Enviadas', (a) => a.status === 'submitted'],
} satisfies Record<string, [string, (a: Assignment) => boolean]>
type Filter = keyof typeof FILTERS

export function RaterHome() {
  const { uid } = useProfile()
  const state = useAsync(useCallback(() => listMyAssignments(uid), [uid]))
  const { find, items, cachedHash } = useLocalFiles()
  const [filter, setFilter] = useState<Filter>('pending')
  const [search, setSearch] = useState('')
  const [campaign, setCampaign] = useState('')

  const local = (a: Assignment): [string, Tone] => {
    const item = find(a.video_id)
    if (!item) return [items.length === 0 ? 'Carpeta sin abrir' : 'No está en la carpeta', items.length === 0 ? 'pending' : 'wait']
    if (!item.ready) return ['Archivos con incidencias', 'bad']
    if (item.csvSha256 !== a.csv_sha256) return ['CSV distinto al registrado', 'bad']
    const hash = cachedHash(item)
    if (hash) return hash === a.video_sha256 ? ['Video verificado', 'ok'] : ['Video distinto al registrado', 'bad']
    return ['Archivos encontrados', 'info']
  }

  const valid = (state.data ?? []).filter((a) => a.status !== 'withdrawn')
  const pending = valid.filter(FILTERS.pending[1])
  const next = pending.find((a) => a.status === 'in_progress') ?? pending.find((a) => ['ok', 'info'].includes(local(a)[1]))
  const available = valid.filter(a => ['ok', 'info'].includes(local(a)[1])).length
  const campaigns = [...new Set(valid.map((a) => a.campaign_id))].sort()

  return (
    <main className="page">
      <div className="page-head">
        <h1>Mis evaluaciones</h1>
        {next && <Link className="button primary" to={`/evaluar/${next.assignment_id}`}>{next.status === 'in_progress' ? `Continuar con ${next.video_id}` : `Empezar con ${next.video_id}`}</Link>}
      </div>
      {state.data && <Metrics items={[
        ['Por hacer', pending.length],
        ['En progreso', valid.filter(FILTERS.in_progress[1]).length],
        ['Enviadas', valid.length - pending.length],
        ['Asignadas', valid.length],
        ['Con archivos locales', available],
      ]} />}
      <FolderBar />
      <Async state={state}>{() => {
        if (valid.length === 0) return <EmptyState title="Todavía no tiene evaluaciones asignadas" action={<button type="button" onClick={() => void state.reload()}>Actualizar</button>}>Cuando un administrador le asigne participantes, aparecerán aquí.</EmptyState>
        const matching = valid.filter((a) => (!campaign || a.campaign_id === campaign) && a.video_id.toLowerCase().includes(search.trim().toLowerCase()))
        const rows = matching.filter(FILTERS[filter][1])
        return (
          <>
            <div className="filters">
              <div className="field grow">Participante<SearchField label="Buscar participante" value={search} onChange={setSearch} /></div>
              {campaigns.length > 1 && <label className="field">Estudio<select value={campaign} onChange={(e) => setCampaign(e.target.value)}><option value="">Todos los estudios</option>{campaigns.map((c) => <option key={c}>{c}</option>)}</select></label>}
              <button type="button" onClick={() => void state.reload()}>Actualizar</button>
            </div>
            <div className="chips" role="group" aria-label="Mostrar">
              {(Object.keys(FILTERS) as Filter[]).map((k) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{FILTERS[k][0]} ({matching.filter(FILTERS[k][1]).length})</button>)}
            </div>
            <DataTable>
              <thead><tr><th>Participante</th><th>Estudio</th><th>Estado</th><th>Progreso</th><th>Archivos en este equipo</th><th /></tr></thead>
              <tbody>{rows.map((a) => {
                const [text, tone] = local(a)
                return (
                  <tr key={a.assignment_id}>
                    <td><b>{a.video_id}</b></td><td>{a.campaign_id}</td>
                    <td><StatusBadge status={a.status} />{a.status === 'reopened' && <><br /><small>{a.reopen_reason}</small></>}{a.incident && <><br /><small>Incidencia informada</small></>}</td>
                    <td>{a.status === 'assigned' ? <span className="muted">—</span> : <span className="meter"><span>{a.decided} de {a.required} decisiones</span><progress max={Math.max(1, a.required)} value={a.decided} aria-label={`Avance de ${a.video_id}`} /></span>}</td>
                    <td><Badge tone={tone}>{text}</Badge></td>
                    <td className="right"><Link className={`button${a.status === 'submitted' ? '' : ' primary'}`} to={`/evaluar/${a.assignment_id}`}>{a.status === 'submitted' ? 'Ver' : a.status === 'in_progress' ? 'Continuar' : 'Evaluar'}</Link></td>
                  </tr>
                )
              })}{rows.length === 0 && <tr><td colSpan={6} className="muted">No hay participantes en esta lista.</td></tr>}</tbody>
            </DataTable>
            <p className="hint">El progreso cuenta decisiones registradas, no puntajes.</p>
          </>
        )
      }}</Async>
    </main>
  )
}
