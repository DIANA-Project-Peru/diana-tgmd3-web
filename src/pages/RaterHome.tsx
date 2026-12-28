import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Assignment } from '../domain/model.ts'
import { listMyAssignments } from '../services/assignments.ts'
import { useLocalFiles } from '../state/localFiles.ts'
import { useProfile } from '../state/session.ts'
import { useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { FolderBar } from '../ui/FolderBar.tsx'

const STATUS: Record<Assignment['status'], string> = { assigned: 'Sin empezar', in_progress: 'En progreso', submitted: 'Enviada', reopened: 'Reabierta', withdrawn: 'Retirada' }
type Filter = 'pending' | 'submitted' | 'all'

export function RaterHome() {
  const { uid } = useProfile()
  const state = useAsync(useCallback(() => listMyAssignments(uid), [uid]))
  const { find, items, cachedHash } = useLocalFiles()
  const [filter, setFilter] = useState<Filter>('pending')
  const [search, setSearch] = useState('')

  const local = (a: Assignment): [string, 'ok' | 'wait' | 'bad'] => {
    const item = find(a.video_id)
    if (!item) return [items.length === 0 ? 'Carpeta sin abrir' : 'No está en la carpeta', 'wait']
    if (!item.ready) return ['Archivos con incidencias', 'bad']
    if (item.csvSha256 !== a.csv_sha256) return ['CSV distinto al registrado', 'bad']
    const hash = cachedHash(item)
    if (hash) return hash === a.video_sha256 ? ['Video verificado', 'ok'] : ['Video distinto al registrado', 'bad']
    return ['Encontrados', 'ok']
  }

  return (
    <main className="page">
      <h1>Mis evaluaciones</h1>
      <FolderBar />
      <Async state={state}>{(all) => {
        const valid = all.filter((a) => a.status !== 'withdrawn')
        const pending = valid.filter((a) => a.status !== 'submitted')
        const rows = (filter === 'all' ? valid : filter === 'pending' ? pending : valid.filter((a) => a.status === 'submitted')).filter((a) => a.video_id.toLowerCase().includes(search.trim().toLowerCase()))
        const next = pending.find((a) => a.status === 'in_progress') ?? pending.find((a) => local(a)[1] === 'ok')
        if (valid.length === 0) return <div className="notice"><strong>Todavía no tiene evaluaciones asignadas</strong><p>Cuando un supervisor le asigne participantes, aparecerán aquí.</p><button type="button" onClick={() => void state.reload()}>Actualizar</button></div>
        return (
          <>
            <div className="toolbar">
              <div className="tabs" role="group" aria-label="Mostrar">
                {([['pending', `Por hacer (${pending.length})`], ['submitted', `Enviadas (${valid.length - pending.length})`], ['all', `Todas (${valid.length})`]] as [Filter, string][]).map(([k, label]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>)}
              </div>
              <input type="search" placeholder="Buscar participante" aria-label="Buscar participante" value={search} onChange={(e) => setSearch(e.target.value)} />
              <button type="button" onClick={() => void state.reload()}>Actualizar</button>
              <span className="spacer" />
              {next && <Link className="button primary" to={`/evaluar/${next.assignment_id}`}>{next.status === 'in_progress' ? `Continuar con ${next.video_id}` : `Empezar con ${next.video_id}`}</Link>}
            </div>
            <table className="data">
              <thead><tr><th>Participante</th><th>Evaluación</th><th>Avance</th><th>Archivos en este equipo</th><th /></tr></thead>
              <tbody>{rows.map((a) => {
                const [text, tone] = local(a)
                return (
                  <tr key={a.assignment_id}>
                    <td><b>{a.video_id}</b><br /><small className="muted">{a.campaign_id}</small></td>
                    <td>{STATUS[a.status]}{a.status === 'reopened' && <><br /><small>{a.reopen_reason}</small></>}{a.incident && <><br /><small>Incidencia informada</small></>}</td>
                    <td>{a.status === 'assigned' ? '—' : <><progress max={Math.max(1, a.required)} value={a.decided} aria-label={`Avance de ${a.video_id}`} /> {a.decided}/{a.required}</>}</td>
                    <td><span className={`tone ${tone}`}>{text}</span></td>
                    <td className="right"><Link className="button" to={`/evaluar/${a.assignment_id}`}>{a.status === 'submitted' ? 'Ver' : a.status === 'in_progress' ? 'Continuar' : 'Evaluar'}</Link></td>
                  </tr>
                )
              })}</tbody>
            </table>
            {rows.length === 0 && <p className="muted">No hay participantes en esta lista.</p>}
          </>
        )
      }}</Async>
    </main>
  )
}
