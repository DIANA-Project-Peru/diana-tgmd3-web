import { useCallback, useMemo, useState } from 'react'
import type { Assignment, Campaign, UserProfile } from '../domain/model.ts'
import { materialIdFor, type AccessPlanResponse, type AccessRunResponse, type Delivery, type DriveGrant, type DriveLink, type LocalReport, type Lot, type Material, type Release } from '../domain/distribution/types.ts'
import { callApi } from '../drive/api.ts'
import { useDrive } from '../drive/driveContext.ts'
import { formatBytes } from '../drive/downloads.ts'
import { listCampaignAssignments } from '../services/assignments.ts'
import { listCampaigns } from '../services/campaigns.ts'
import { createDelivery, deliveryUrl, listDeliveries, regenerateDelivery, revokeDelivery } from '../services/deliveries.ts'
import { listLots } from '../services/lots.ts'
import { listMaterials } from '../services/materials.ts'
import { authorizeRelease, listLocalReports, listReleases, revokeRelease } from '../services/releases.ts'
import { list } from '../services/refs.ts'
import { listUsers } from '../services/users.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { Badge, type Tone } from '../ui/Badge.tsx'
import { DataTable } from '../ui/DataTable.tsx'
import { Dialog, ReasonDialog } from '../ui/Dialog.tsx'
import { Metrics } from '../ui/Metrics.tsx'

interface Data {
  campaigns: Campaign[]; users: UserProfile[]; lots: Lot[]; assignments: Assignment[]; materials: Material[]
  links: DriveLink[]; grants: DriveGrant[]; deliveries: Delivery[]; releases: Release[]; reports: LocalReport[]
}
const OPEN = new Set(['assigned', 'in_progress', 'reopened'])

export function DistributionPage() {
  const drive = useDrive()
  const state = useAsync(useCallback(async (): Promise<Data> => {
    const campaigns = await listCampaigns()
    const [users, lots, assignments, materials, links, grants, deliveries, releases, reports] = await Promise.all([
      listUsers(), Promise.all(campaigns.map((c) => listLots(c.campaign_id))).then((x) => x.flat()),
      Promise.all(campaigns.map((c) => listCampaignAssignments(c.campaign_id))).then((x) => x.flat()),
      listMaterials(), list<DriveLink>('drive_links'), list<DriveGrant>('drive_grants'), listDeliveries(), listReleases(), listLocalReports(),
    ])
    return { campaigns, users, lots, assignments, materials, links, grants, deliveries, releases, reports }
  }, []))
  const [updating, setUpdating] = useState<{ uid?: string } | null>(null)
  return (
    <main className="page">
      <div className="page-head">
        <div><h1>Distribución</h1><p>Qué material tiene cada persona, sus accesos en Google Drive y qué puede borrar de su equipo.</p></div>
        <div className="actions">
          <button type="button" onClick={() => void state.reload()}>Actualizar</button>
          <button type="button" className="primary" disabled={!drive.status?.configured} onClick={() => setUpdating({})}>Actualizar accesos</button>
        </div>
      </div>
      {drive.status && !drive.status.configured && <div className="notice warn"><strong>Google Drive no está configurado en este entorno</strong><p>Las funciones del servidor no tienen todavía sus credenciales. Puede registrar y asignar participantes; los evaluadores trabajarán con carpetas locales hasta que se configure (docs/29).</p></div>}
      <Async state={state}>{(data) => <Board data={data} reload={state.reload} onUpdate={setUpdating} />}</Async>
      {updating && <AccessDialog uid={updating.uid} onClose={() => { setUpdating(null); void state.reload() }} />}
    </main>
  )
}

function Board({ data, reload, onUpdate }: { data: Data; reload: () => Promise<void>; onUpdate: (s: { uid?: string }) => void }) {
  const profile = useProfile()
  const action = useAction()
  const [notice, setNotice] = useState('')
  const [releasing, setReleasing] = useState<{ user: UserProfile; campaign: string; lot: string | null } | null>(null)
  const [revoking, setRevoking] = useState<Release | null>(null)
  const [onlyProblems, setOnlyProblems] = useState(true)
  const materials = useMemo(() => new Map(data.materials.map((m) => [m.material_id, m])), [data.materials])
  const users = new Map(data.users.map((u) => [u.uid, u]))
  const links = new Map(data.links.filter((l) => l.state === 'linked').map((l) => [l.uid, l]))
  const activeGrants = new Set(data.grants.filter((g) => g.state === 'active' || g.state === 'external').map((g) => `${g.uid}|${g.file_id}`))
  const current = data.materials.filter((m) => m.status === 'current')
  const inDrive = current.filter((m) => m.sync_state === 'synced' && m.drive_video_id && m.drive_csv_id)
  const pendingSync = current.filter((m) => m.sync_state !== 'synced' || !m.drive_video_id || !m.drive_csv_id)
  const invalid = current.filter((m) => m.validation === 'invalid')
  const pendingAccess = data.grants.filter((g) => ['pending_grant', 'pending_revoke', 'error'].includes(g.state))

  // Una fila por persona, ronda y lote.
  const groups = new Map<string, { user: UserProfile; campaign: string; lot: string | null; rows: Assignment[] }>()
  for (const a of data.assignments) {
    if (a.status === 'withdrawn') continue
    const user = users.get(a.rater_uid)
    if (!user) continue
    const key = `${a.rater_uid}|${a.campaign_id}|${a.lot_id ?? ''}`
    const g = groups.get(key) ?? { user, campaign: a.campaign_id, lot: a.lot_id ?? null, rows: [] }
    g.rows.push(a)
    groups.set(key, g)
  }
  const lotName = (campaign: string, lot: string | null) => (lot ? data.lots.find((l) => l.campaign_id === campaign && l.lot_id === lot)?.name ?? lot : 'Sin lote')
  const delivery = (uid: string, campaign: string, lot: string | null) => data.deliveries.find((d) => d.rater_uid === uid && d.campaign_id === campaign && d.lot_id === lot && d.status === 'active')
  const copy = (d: Delivery) => action.run(async () => { await navigator.clipboard.writeText(deliveryUrl(d.delivery_id)); setNotice(`Enlace de ${d.rater_code} copiado. Compártalo por correo o WhatsApp: solo funciona con la sesión de esa persona.`) })

  const access = (g: { user: UserProfile; rows: Assignment[] }): [string, Tone] => {
    if (!links.has(g.user.uid)) return ['Sin cuenta de Google', 'wait']
    let needed = 0, granted = 0, missing = 0
    for (const a of g.rows) {
      const m = materials.get(materialIdFor(a.video_id, a.video_sha256, a.csv_sha256))
      if (!m?.drive_video_id || !m.drive_csv_id) { missing += 1; continue }
      needed += 2
      granted += Number(activeGrants.has(`${g.user.uid}|${m.drive_video_id}`)) + Number(activeGrants.has(`${g.user.uid}|${m.drive_csv_id}`))
    }
    if (data.grants.some((x) => x.uid === g.user.uid && x.state === 'pending_revoke')) return ['Revocación pendiente', 'bad']
    if (missing > 0 && needed === 0) return ['Material sin sincronizar', 'wait']
    return granted === needed ? [missing ? `Vigentes · ${missing} sin material` : 'Vigentes', 'ok'] : [`Pendientes (${(needed - granted) / 2})`, 'wait']
  }

  return (
    <>
      <Metrics items={[
        ['Materiales vigentes', current.length],
        ['En Google Drive', inDrive.length],
        ['Pendientes de sincronizar', pendingSync.length],
        ['Inconsistentes', invalid.length],
        ['Evaluadores activos', data.users.filter((u) => u.role === 'rater' && u.status === 'active').length],
        ['Cuentas de Google vinculadas', links.size],
        ['Accesos pendientes', pendingAccess.length],
        ['Tamaño en Drive', formatBytes(inDrive.reduce((a, m) => a + m.video_size + m.csv_size, 0))],
      ]} />
      {notice && <p className="notice done" role="status">{notice}</p>}
      {action.error && <p role="alert" className="notice bad">{action.error}</p>}

      <section className="panel">
        <div className="panel-head"><div><h2>Material por persona y lote</h2><p>«Accesos» compara las asignaciones vigentes con los permisos que Drive confirmó. Lo que ocurre en el equipo de cada persona solo se conoce si ella lo declara.</p></div></div>
        {groups.size === 0 ? <p className="muted">Todavía no hay asignaciones.</p> : (
          <DataTable>
            <thead><tr><th>Usuario</th><th>Estudio · lote</th><th className="num">Asignados</th><th className="num">Enviadas</th><th className="num">Tamaño</th><th>Accesos</th><th>Equipo local</th><th /></tr></thead>
            <tbody>{[...groups.values()].sort((a, b) => a.user.code.localeCompare(b.user.code) || a.campaign.localeCompare(b.campaign) || (a.lot ?? '').localeCompare(b.lot ?? '')).map((g) => {
              const submitted = g.rows.filter((a) => a.status === 'submitted').length
              const [label, tone] = access(g)
              const d = delivery(g.user.uid, g.campaign, g.lot)
              const deleted = data.reports.filter((r) => r.uid === g.user.uid && g.rows.some((a) => a.video_id === r.video_id))
              const verified = deleted.filter((r) => r.state === 'deleted_verified').length
              const lot = data.lots.find((l) => l.campaign_id === g.campaign && l.lot_id === g.lot) ?? null
              return (
                <tr key={`${g.user.uid}|${g.campaign}|${g.lot}`}>
                  <td><b>{g.user.code}</b><br /><small>{g.user.display_name}</small></td>
                  <td>{g.campaign}<br /><small>{lotName(g.campaign, g.lot)}</small></td>
                  <td className="num">{g.rows.length}</td>
                  <td className="num">{submitted}</td>
                  <td className="num">{formatBytes(g.rows.reduce((a, r) => a + (r.video_size ?? 0), 0))}</td>
                  <td><Badge tone={tone}>{label}</Badge></td>
                  <td>{deleted.length === 0 ? <span className="muted">Sin declaraciones</span> : <small>{verified} {verified === 1 ? 'borrado comprobado' : 'borrados comprobados'}{deleted.length > verified && ` · ${deleted.length - verified} ${deleted.length - verified === 1 ? 'borrado' : 'borrados'} a mano (sin comprobar)`}</small>}</td>
                  <td className="right actions">
                    {d ? <button type="button" onClick={() => void copy(d)}>Copiar enlace</button>
                      : <button type="button" disabled={action.busy} onClick={() => void action.run(async () => { const n = await createDelivery(profile, g.user, g.campaign, lot); await reload(); await copy(n) })}>Crear enlace</button>}
                    {d && <button type="button" disabled={action.busy} onClick={() => { if (window.confirm('El enlace anterior dejará de funcionar. ¿Generar uno nuevo?')) void action.run(async () => { const n = await regenerateDelivery(profile, d, lot); await reload(); await copy(n) }) }}>Regenerar</button>}
                    {d && <button type="button" className="danger" disabled={action.busy} onClick={() => { if (window.confirm('¿Revocar el enlace? La persona seguirá viendo sus asignaciones en «Mis evaluaciones».')) void action.run(async () => { await revokeDelivery(d.delivery_id); await reload() }) }}>Revocar</button>}
                    <button type="button" onClick={() => onUpdate({ uid: g.user.uid })}>Actualizar accesos</button>
                    {submitted > 0 && <button type="button" onClick={() => setReleasing({ user: g.user, campaign: g.campaign, lot: g.lot })}>Liberar</button>}
                  </td>
                </tr>
              )
            })}</tbody>
          </DataTable>
        )}
      </section>

      <section className="panel">
        <div className="panel-head"><div><h2>Autorizaciones de liberación</h2><p>Autorizar no borra nada: la persona confirma el borrado en su equipo y la aplicación lo comprueba.</p></div></div>
        {data.releases.length === 0 ? <p className="muted">No hay autorizaciones.</p> : (
          <DataTable compact>
            <thead><tr><th>Usuario</th><th>Estudio · lote</th><th className="num">Participantes</th><th className="num">Espacio</th><th>Estado</th><th>Declarado por la persona</th><th /></tr></thead>
            <tbody>{data.releases.map((r) => {
              const reports = data.reports.filter((x) => x.release_id === r.release_id)
              return (
                <tr key={r.release_id}>
                  <td>{r.rater_code}</td><td>{r.campaign_id}<br /><small>{lotName(r.campaign_id, r.lot_id)}</small></td><td className="num">{r.video_ids.length}</td><td className="num">{formatBytes(r.bytes)}</td>
                  <td><Badge tone={r.status === 'authorized' ? 'progress' : 'pending'}>{r.status === 'authorized' ? 'Autorizada' : 'Revocada'}</Badge></td>
                  <td>{reports.filter((x) => x.state === 'deleted_verified').length} comprobados · {reports.filter((x) => x.state === 'deleted_manual').length} manuales · {r.video_ids.length - reports.length} sin declarar</td>
                  <td className="right">{r.status === 'authorized' && <button type="button" onClick={() => setRevoking(r)}>Revocar</button>}</td>
                </tr>
              )
            })}</tbody>
          </DataTable>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <div><h2>Materiales</h2><p>Los registra la herramienta de sincronización de Phantom (docs/30). Una versión vinculada a evaluaciones nunca se sobrescribe.</p></div>
          <label className="check"><input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} /> Solo los que requieren atención</label>
        </div>
        <DataTable compact>
          <thead><tr><th>Participante</th><th>Versión</th><th className="num">Tamaño</th><th className="num">Segmentos</th><th>Validación</th><th>Google Drive</th><th>Comprobado</th></tr></thead>
          <tbody>{data.materials.filter((m) => !onlyProblems || m.status !== 'current' || m.validation !== 'valid' || m.sync_state !== 'synced').map((m) => (
            <tr key={m.material_id}>
              <td><b>{m.video_id}</b></td><td><small>{m.status === 'current' ? 'Vigente' : 'Sustituida'} · {m.video_sha256.slice(0, 8)}</small></td><td className="num">{formatBytes(m.video_size)}</td><td className="num">{m.segments}</td>
              <td><Badge tone={m.validation === 'valid' ? 'ok' : 'bad'}>{m.validation === 'valid' ? 'Válido' : 'Con errores'}</Badge>{m.issues.length > 0 && <><br /><small>{m.issues.slice(0, 2).join(' ')}</small></>}</td>
              <td><Badge tone={m.sync_state === 'synced' ? 'ok' : m.sync_state === 'error' ? 'bad' : 'wait'}>{m.sync_state === 'synced' ? 'Disponible' : m.sync_state === 'error' ? 'Error' : 'Pendiente'}</Badge>{m.sync_error && <><br /><small className="tone bad">{m.sync_error}</small></>}</td>
              <td><small>{m.checked_at.slice(0, 10)}</small></td>
            </tr>
          ))}{data.materials.length === 0 && <tr><td colSpan={7} className="muted">Todavía no hay materiales registrados. Ejecute la sincronización en Phantom (docs/30).</td></tr>}</tbody>
        </DataTable>
      </section>

      {releasing && <ReleaseDialog {...releasing} data={data} onClose={() => setReleasing(null)} onDone={async (n) => { setReleasing(null); setNotice(`Se autorizó la liberación de ${n} participantes. La persona verá un aviso en su panel.`); await reload() }} />}
      {revoking && <ReasonDialog title={`Revocar la autorización de ${revoking.rater_code}`} confirm="Revocar autorización" description="La persona dejará de ver el aviso. Lo que ya borró no se recupera desde aquí: puede volver a descargarlo si sigue autorizada." busy={action.busy} error={action.error}
        onClose={() => setRevoking(null)} onConfirm={(reason) => void action.run(async () => { await revokeRelease(profile, revoking, reason); setRevoking(null); await reload() })} />}
    </>
  )
}

/** Solo lo enviado y que la persona no necesita en ninguna otra asignación abierta. */
function ReleaseDialog({ user, campaign, lot, data, onClose, onDone }: { user: UserProfile; campaign: string; lot: string | null; data: Data; onClose: () => void; onDone: (n: number) => Promise<void> }) {
  const profile = useProfile()
  const action = useAction()
  const [note, setNote] = useState('')
  const own = data.assignments.filter((a) => a.rater_uid === user.uid && a.campaign_id === campaign && (a.lot_id ?? null) === lot && a.status !== 'withdrawn')
  const authorized = new Set(data.releases.filter((r) => r.rater_uid === user.uid && r.status === 'authorized').flatMap((r) => r.video_ids))
  const rows = own.map((a) => {
    const elsewhere = data.assignments.some((b) => b.rater_uid === user.uid && b.video_id === a.video_id && b.assignment_id !== a.assignment_id && OPEN.has(b.status))
    const blocked = a.status !== 'submitted' ? 'Evaluación sin enviar' : elsewhere ? 'Lo necesita en otro lote o ronda abiertos' : authorized.has(a.video_id) ? 'Ya autorizado' : ''
    return { a, blocked }
  })
  const ready = rows.filter((r) => !r.blocked)
  const pending = own.filter((a) => a.status !== 'submitted').length
  return (
    <Dialog title={`Autorizar liberación de archivos · ${user.code}`} onClose={onClose} wide>
      <Metrics items={[['Participantes', own.length], ['Evaluaciones enviadas', own.length - pending], ['Pendientes', pending], ['Se pueden liberar', ready.length]]} />
      <p>Se autoriza a {user.code} a borrar de su equipo los archivos de {ready.length} participantes de {lot ?? 'este estudio'}. No se borra nada en Google Drive, en Phantom ni en DIANA.</p>
      <DataTable compact><thead><tr><th>Participante</th><th>Estado</th><th>Condición</th></tr></thead>
        <tbody>{rows.map(({ a, blocked }) => <tr key={a.assignment_id}><td>{a.video_id}</td><td>{a.status === 'submitted' ? 'Enviada' : 'Sin enviar'}</td><td>{blocked ? <span className="tone bad">{blocked}</span> : 'Se puede liberar'}</td></tr>)}</tbody></DataTable>
      <label className="field">Nota para la persona (opcional)<input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {action.error && <p role="alert">{action.error}</p>}
      <div className="actions"><button type="button" onClick={onClose}>Cancelar</button>
        <button type="button" className="primary" disabled={ready.length === 0 || action.busy} onClick={() => void action.run(async () => {
          await authorizeRelease(profile, { campaign_id: campaign, lot_id: lot, rater: user, note, items: ready.map(({ a }) => ({ video_id: a.video_id, video_sha256: a.video_sha256, csv_sha256: a.csv_sha256, bytes: a.video_size ?? 0 })) })
          await onDone(ready.length)
        })}>Autorizar liberación de {ready.length}</button></div>
    </Dialog>
  )
}

/** Previsualiza (sin escribir) y después aplica por bloques, con progreso y reanudación. */
function AccessDialog({ uid, onClose }: { uid?: string; onClose: () => void }) {
  const action = useAction()
  const [plan, setPlan] = useState<AccessPlanResponse | null>(null)
  const [run, setRun] = useState<AccessRunResponse | null>(null)
  const preview = () => action.run(async () => setPlan(await callApi<AccessPlanResponse>('access-plan', { uid, dry_run: true })))
  const apply = () => action.run(async () => {
    const created = await callApi<AccessPlanResponse>('access-plan', { uid })
    if (!created.job_id) { setRun({ ok: true, state: 'done', next: 0, total: 0, applied: 0, failed: 0, errors: [] }); return }
    let last: AccessRunResponse
    let stalls = 0
    let before = -1
    do {
      last = await callApi<AccessRunResponse>('access-run', { job_id: created.job_id })
      setRun(last)
      // Si Drive limita la velocidad, la función se detiene sin avanzar: se espera y se reintenta.
      stalls = last.next === before ? stalls + 1 : 0
      before = last.next
      if (stalls > 0) await new Promise((r) => setTimeout(r, Math.min(30_000, 3000 * 2 ** stalls)))
    } while (last.state !== 'done' && last.state !== 'failed' && stalls < 6)
  })
  return (
    <Dialog title={uid ? 'Actualizar accesos de esta persona' : 'Actualizar accesos'} onClose={onClose} wide>
      <p>Compara las asignaciones vigentes con los permisos de Google Drive y propone solo los cambios necesarios. Los permisos que existían antes de DIANA no se tocan. Nada se envía por correo.</p>
      {!plan && <button type="button" className="primary" disabled={action.busy} onClick={() => void preview()}>{action.busy ? 'Calculando…' : 'Previsualizar cambios'}</button>}
      {plan && (
        <>
          <Metrics items={[['Permisos por conceder', plan.summary.grant], ['Permisos por retirar', plan.summary.revoke], ['Sin cambios', plan.summary.unchanged], ['Sin material en Drive', plan.summary.missing_material.length], ['Sin cuenta de Google', plan.summary.unlinked.length]]} />
          {plan.summary.unlinked.length > 0 && <p className="hint">Sin cuenta vinculada (no recibirán acceso hasta vincularla): {plan.summary.unlinked.join(', ')}.</p>}
          {plan.summary.missing_material.length > 0 && <p className="hint">Sin material sincronizado: {plan.summary.missing_material.slice(0, 20).join(', ')}{plan.summary.missing_material.length > 20 ? '…' : ''}.</p>}
          {plan.preview.length > 0 && <details><summary>Ver los primeros {plan.preview.length} cambios</summary><ul className="todo-list">{plan.preview.map((o, i) => <li key={i}>{o.action === 'grant' ? 'Conceder' : 'Retirar'} · {o.user_code} · {o.video_id} ({o.kind === 'video' ? 'MP4' : 'CSV'})</li>)}</ul></details>}
          {run && (
            <div className="transfer" role="status">
              <span>{run.state === 'done' ? 'Terminado' : run.state === 'failed' ? 'Detenido' : 'Aplicando…'} · {run.applied} aplicados · {run.failed} con error · {run.next} de {run.total}</span>
              <progress max={Math.max(1, run.total)} value={run.next} aria-label="Avance de la actualización de accesos" />
            </div>
          )}
          {run && run.errors.length > 0 && <ul className="todo-list">{run.errors.slice(0, 20).map((e) => <li key={e.index} className="tone bad">Operación {e.index + 1}: {e.message}</li>)}</ul>}
          {action.error && <p role="alert">{action.error}</p>}
          <div className="actions">
            <button type="button" onClick={onClose}>{run?.state === 'done' ? 'Cerrar' : 'Cancelar'}</button>
            {run?.state !== 'done' && <button type="button" className="primary" disabled={action.busy || plan.summary.grant + plan.summary.revoke === 0} onClick={() => void apply()}>{run ? 'Reanudar' : `Aplicar ${plan.summary.grant + plan.summary.revoke} cambios`}</button>}
          </div>
        </>
      )}
    </Dialog>
  )
}
