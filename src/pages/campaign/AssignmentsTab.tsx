import { useState } from 'react'
import type { Assignment } from '../../domain/model.ts'
import { reopenAssignment, withdrawAssignment } from '../../services/assignments.ts'
import { useProfile } from '../../state/session.ts'
import { useAction } from '../../state/useAsync.ts'
import { StatusBadge } from '../../ui/Badge.tsx'
import { DataTable } from '../../ui/DataTable.tsx'
import { ReasonDialog } from '../../ui/Dialog.tsx'
import { formatDate } from '../../ui/format.ts'
import type { CampaignData } from '../CampaignPage.tsx'

const STATUS: Record<Assignment['status'], string> = { assigned: 'Sin empezar', in_progress: 'En progreso', submitted: 'Enviadas', reopened: 'Reabiertas', withdrawn: 'Retiradas' }

export function AssignmentsTab({ data, reload }: { data: CampaignData; reload: () => Promise<void> }) {
  const profile = useProfile()
  const action = useAction()
  const [open, setOpen] = useState<{ kind: 'reopen' | 'withdraw'; value: Assignment } | null>(null)
  const [rater, setRater] = useState('')
  const [status, setStatus] = useState('')
  const active = new Set(data.cases.filter((c) => c.status === 'active').map((c) => c.case_id))
  const current = data.assignments.filter((a) => active.has(a.case_id))
  const raters = [...new Map(current.map((a) => [a.rater_uid, a.rater_code]))].sort((a, b) => a[1].localeCompare(b[1]))
  const rows = current.filter((a) => (!rater || a.rater_uid === rater) && (!status || (status === 'incident' ? a.incident !== '' : a.status === status)))
  const confirm = (reason: string) => void action.run(async () => {
    await (open!.kind === 'reopen' ? reopenAssignment : withdrawAssignment)(profile, open!.value, reason)
    setOpen(null)
    await reload()
  })
  if (current.length === 0) return <div className="notice"><h3>Todavía no hay asignaciones</h3><p>Se crean en «Participantes»: marque a quiénes asignar y elija un evaluador.</p></div>
  return (
    <>
      <DataTable compact>
        <thead><tr><th>Evaluador</th><th>Avance</th><th className="num">Sin empezar</th><th className="num">En progreso</th><th className="num">Enviadas</th></tr></thead>
        <tbody>{raters.map(([uid, code]) => {
          const own = current.filter((a) => a.rater_uid === uid && a.status !== 'withdrawn')
          const n = (...s: string[]) => own.filter((a) => s.includes(a.status)).length
          return <tr key={uid}><td><b>{code}</b></td><td><progress max={Math.max(1, own.length)} value={n('submitted')} aria-label={`Avance de ${code}`} /> {own.length > 0 ? Math.round((n('submitted') / own.length) * 100) : 0} %</td><td className="num">{n('assigned', 'reopened')}</td><td className="num">{n('in_progress')}</td><td className="num">{n('submitted')}</td></tr>
        })}</tbody>
      </DataTable>
      <div className="filters">
        <label className="field">Evaluador<select aria-label="Filtrar por evaluador" value={rater} onChange={(e) => setRater(e.target.value)}><option value="">Todos los evaluadores</option>{raters.map(([uid, code]) => <option key={uid} value={uid}>{code}</option>)}</select></label>
        <label className="field">Estado<select aria-label="Filtrar por estado" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos los estados</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="incident">Con incidencia</option></select></label>
        <span className="muted">{rows.length} asignaciones</span>
      </div>
      <DataTable>
        <thead><tr><th>Participante</th><th>Evaluador</th><th>Estado</th><th>Decisiones</th><th>Última actividad</th><th /></tr></thead>
        <tbody>{rows.map((a) => (
          <tr key={a.assignment_id}>
            <td><b>{a.video_id}</b></td><td>{a.rater_code}</td>
            <td><StatusBadge status={a.status} suffix={a.revision > 1 ? ` · revisión ${a.revision}` : ''} />{a.incident && <><br /><small className="tone bad">Incidencia: {a.incident}</small></>}</td>
            <td><span className="meter"><span>{a.decided} de {a.required}</span><progress max={Math.max(1, a.required)} value={a.decided} aria-label={`Decisiones de ${a.rater_code} en ${a.video_id}`} /></span></td><td>{formatDate(a.updated_at)}</td>
            <td className="right">
              {(a.status === 'submitted' || a.status === 'withdrawn') && <button type="button" onClick={() => { action.clear(); setOpen({ kind: 'reopen', value: a }) }}>Reabrir</button>}
              {a.status !== 'withdrawn' && <button type="button" onClick={() => { action.clear(); setOpen({ kind: 'withdraw', value: a }) }}>Retirar</button>}
            </td>
          </tr>
        ))}</tbody>
      </DataTable>
      <p className="hint">Aquí se ve el avance, no las respuestas. Para reasignar un participante, retire la asignación y asigne a otra persona en «Participantes».</p>
      {open && <ReasonDialog busy={action.busy} error={action.error} onClose={() => setOpen(null)} onConfirm={confirm}
        title={`${open.kind === 'reopen' ? 'Reabrir' : 'Retirar'} ${open.value.video_id} de ${open.value.rater_code}`} confirm={open.kind === 'reopen' ? 'Reabrir evaluación' : 'Retirar asignación'}
        description={open.kind === 'reopen' ? 'El evaluador trabajará sobre una copia nueva. La evaluación enviada se conserva sin cambios. El evaluador verá este motivo.' : 'El evaluador dejará de poder guardar en este caso. Lo que haya registrado se conserva.'} />}
    </>
  )
}
