import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Case } from '../../domain/model.ts'
import { pendingSkills } from '../../domain/cases/selection.ts'
import type { LocalItem } from '../../media/inventory.ts'
import { applyDistribution } from '../../services/distribution.ts'
import { listLots } from '../../services/lots.ts'
import { listMaterials, registerFromMaterials, registrable } from '../../services/materials.ts'
import { lotDocId, materialIdFor } from '../../domain/distribution/types.ts'
import { formatBytes } from '../../drive/downloads.ts'
import { registerCase, supersedeCase, type CaseSource } from '../../services/cases.ts'
import { listUsers } from '../../services/users.ts'
import { useLocalFiles } from '../../state/localFiles.ts'
import { useProfile } from '../../state/session.ts'
import { useAction, useAsync } from '../../state/useAsync.ts'
import { Badge } from '../../ui/Badge.tsx'
import { DataTable } from '../../ui/DataTable.tsx'
import { ReasonDialog } from '../../ui/Dialog.tsx'
import { FolderBar } from '../../ui/FolderBar.tsx'
import { SubsetPicker } from '../../ui/SubsetPicker.tsx'
import type { CampaignData } from '../CampaignPage.tsx'

const SOURCE = { auto: 'Automática (dos elegibles)', supervisor: 'Confirmada por administrador', rater: 'Confirmada por evaluador' }

export function CasesTab({ data, reload, notify }: { data: CampaignData; reload: () => Promise<void>; notify: (text: string) => void }) {
  const profile = useProfile()
  const { items, hash } = useLocalFiles()
  const { campaign, cases, assignments } = data
  const users = useAsync(useCallback(async () => (await listUsers()).filter((u) => u.role === 'rater' && u.status === 'active'), []))
  const lots = useAsync(useCallback(() => listLots(campaign.campaign_id), [campaign.campaign_id]))
  // El catálogo de materiales solo existe si se usa la sincronización con Google Drive.
  const catalog = useAsync(useCallback(() => listMaterials().catch(() => []), []))
  const [lot, setLot] = useState('')
  const [fromCatalog, setFromCatalog] = useState<Set<string>>(new Set())
  const action = useAction()
  const [step, setStep] = useState('')
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [rater, setRater] = useState('')
  const [replacing, setReplacing] = useState<Case | null>(null)
  const active = cases.filter((c) => c.status === 'active')
  const byVideo = new Map(active.map((c) => [c.video_id, c]))
  const fresh = items.filter((i) => i.ready && !cases.some((c) => c.video_id === i.id))
  const changed = (c: Case) => { const item = items.find((i) => i.id === c.video_id); return item?.ready && item.csvSha256 !== c.csv_sha256 }

  // Si la fuente no declara la huella del video, se calcula aquí.
  const sourceOf = async (item: LocalItem): Promise<CaseSource> => ({
    segmentation: item.segmentation!, csvSha256: item.csvSha256!, videoSize: item.video!.size,
    videoSha256: item.segmentation!.video_sha256 ?? (await hash(item, () => {}, new AbortController().signal)),
  })
  const register = (selected: LocalItem[]) => action.run(async () => {
    let done = 0
    try {
      for (const item of selected) {
        setStep(`Registrando ${done + 1} de ${selected.length}…`)
        await registerCase(profile, campaign, await sourceOf(item))
        done += 1
      }
      notify(`Se registraron ${done} participantes. Los videos no se enviaron.`)
    } finally { setStep(''); await reload() }
  })
  const assign = () => action.run(async () => {
    const user = users.data!.find((u) => u.uid === rater)!
    const targets = active.filter((c) => chosen.has(c.case_id) && !assignments.some((a) => a.case_id === c.case_id && a.rater_uid === rater && a.status !== 'withdrawn'))
    const target = lot ? lots.data?.find((l) => lotDocId(l.campaign_id, l.lot_id) === lotDocId(campaign.campaign_id, lot)) ?? null : null
    // Diseño previsto: cuántos evaluadores vigentes tendrá cada caso con esta asignación.
    const planned = new Map(targets.map((c) => [c.case_id, Math.min(3, 1 + assignments.filter((a) => a.case_id === c.case_id && a.status !== 'withdrawn').length) as 1 | 2 | 3]))
    try {
      const done = await applyDistribution(profile, campaign, active, targets.map((c) => ({ case_id: c.case_id, video_id: c.video_id, rater_uid: user.uid, rater_code: user.code, video_size: c.video_size })), { lot: target, planned, existing: assignments })
      notify(`${user.code} recibió ${done.done - done.skipped} participantes${target ? ` en ${target.lot_id}` : ''}.`)
      setChosen(new Set())
    } finally { await reload() }
  })
  const registered = new Set(cases.map((c) => c.video_id))
  const catalogFresh = (catalog.data ?? []).filter((m) => registrable(m) && !registered.has(m.video_id))
  const importCatalog = () => action.run(async () => {
    const list = catalogFresh.filter((m) => fromCatalog.has(m.material_id))
    try {
      const n = await registerFromMaterials(profile, campaign, list, (done) => setStep(`Registrando ${done} de ${list.length}…`))
      notify(`Se registraron ${n} participantes desde el catálogo de materiales. Ningún video pasó por este equipo.`)
      setFromCatalog(new Set())
    } finally { setStep(''); await reload() }
  })
  const replace = (c: Case, reason: string) => action.run(async () => {
    const item = items.find((i) => i.id === c.video_id)
    const source: CaseSource = item?.ready ? await sourceOf(item) : {
      segmentation: { contract: c.segmentation_contract, source_id: c.video_id, revision: c.segmentation_revision, video_sha256: c.video_sha256, fps: c.fps, segments: c.segments },
      csvSha256: c.csv_sha256, videoSha256: c.video_sha256, videoSize: c.video_size,
    }
    await supersedeCase(profile, campaign, c, source, assignments.filter((a) => a.case_id === c.case_id), reason)
    setReplacing(null)
    notify(`${c.video_id} tiene la versión ${c.version + 1}. La anterior y sus evaluaciones se conservan. Revise ahora sus intentos y su lateralidad en «Preparación», antes de que alguien empiece.`)
    await reload()
  })

  return (
    <>
      {catalogFresh.length > 0 && campaign.status === 'active' && (
        <section className="panel" aria-label="Registrar desde el catálogo de materiales">
          <div className="panel-head">
            <div><h2>Registrar desde el catálogo de materiales</h2><p>{catalogFresh.length} participantes sincronizados en Google Drive todavía no están en este estudio. La segmentación y las huellas vienen de la sincronización.</p></div>
            <div className="actions">
              <button type="button" onClick={() => setFromCatalog(fromCatalog.size === catalogFresh.length ? new Set() : new Set(catalogFresh.map((m) => m.material_id)))}>{fromCatalog.size === catalogFresh.length ? 'Quitar selección' : 'Marcar todos'}</button>
              <button type="button" className="primary" disabled={fromCatalog.size === 0 || action.busy} onClick={() => void importCatalog()}>{step || `Registrar ${fromCatalog.size}`}</button>
            </div>
          </div>
          <details><summary>Ver los {catalogFresh.length} participantes</summary>
            <DataTable compact><thead><tr><th><span className="sr">Marcar</span></th><th>Participante</th><th className="num">Segmentos</th><th>Intentos</th><th className="num">Tamaño</th></tr></thead>
              <tbody>{catalogFresh.map((m) => <tr key={m.material_id}><td><input type="checkbox" aria-label={`Marcar ${m.video_id}`} checked={fromCatalog.has(m.material_id)} onChange={(e) => { const s = new Set(fromCatalog); if (e.target.checked) s.add(m.material_id); else s.delete(m.material_id); setFromCatalog(s) }} /></td><td>{m.video_id}</td><td className="num">{m.segments}</td><td>{m.pending_skills === 0 ? 'Dos elegibles' : `Por elegir en ${m.pending_skills}`}</td><td className="num">{formatBytes(m.video_size)}</td></tr>)}</tbody></DataTable>
          </details>
        </section>
      )}
      <FolderBar />
      {fresh.length > 0 && campaign.status === 'active' && <SubsetPicker items={fresh} busy={step} onRegister={(chosenItems) => void register(chosenItems)} />}
      {action.error && !replacing && <p role="alert">{action.error}</p>}
      {active.length > 0 && (
        <>
          <div className="toolbar">
            <button type="button" onClick={() => setChosen(chosen.size === active.length ? new Set() : new Set(active.map((c) => c.case_id)))}>{chosen.size === active.length ? 'Quitar selección' : 'Seleccionar todos'}</button>
            <select aria-label="Evaluador" value={rater} onChange={(e) => setRater(e.target.value)}><option value="">Elegir evaluador…</option>{users.data?.map((u) => <option key={u.uid} value={u.uid}>{u.code} · {u.display_name}</option>)}</select>
            {(lots.data?.filter((l) => l.status === 'open').length ?? 0) > 0 && <select aria-label="Lote" value={lot} onChange={(e) => setLot(e.target.value)}><option value="">Sin lote</option>{lots.data!.filter((l) => l.status === 'open').map((l) => <option key={l.lot_id} value={l.lot_id}>{l.lot_id} · {l.name}</option>)}</select>}
            <button type="button" className="primary" disabled={!rater || chosen.size === 0 || action.busy} onClick={() => void assign()}>Asignar {chosen.size > 0 ? chosen.size : ''}</button>
            {users.data?.length === 0 && <span className="hint">No hay evaluadores habilitados. Un administrador puede invitarlos.</span>}
          </div>
          <DataTable>
            <thead><tr><th><span className="sr">Seleccionar</span></th><th>Participante</th><th>Segmentos</th><th>Intentos puntuables</th><th>Evaluadores</th><th /></tr></thead>
            <tbody>{active.map((c) => {
              const pending = pendingSkills(c.selection).length
              const own = assignments.filter((a) => a.case_id === c.case_id && a.status !== 'withdrawn')
              return (
                <tr key={c.case_id}>
                  <td><input type="checkbox" aria-label={`Seleccionar ${c.video_id}`} checked={chosen.has(c.case_id)} onChange={(e) => { const next = new Set(chosen); if (e.target.checked) next.add(c.case_id); else next.delete(c.case_id); setChosen(next) }} /></td>
                  <td><b>{c.video_id}</b>{c.version > 1 && <small> · versión {c.version}</small>}{catalog.data && catalog.data.length > 0 && !catalog.data.some((m) => m.material_id === materialIdFor(c.video_id, c.video_sha256, c.csv_sha256) && registrable(m)) && <><br /><small className="tone bad">Sin material sincronizado en Google Drive</small></>}{changed(c) && <><br /><small className="tone bad">El CSV de la carpeta es distinto al registrado</small></>}</td>
                  <td>{c.segments.length}</td>
                  <td>{c.selection_state === 'pending' ? <Badge tone="wait">Por elegir en {pending} {pending === 1 ? 'habilidad' : 'habilidades'}</Badge> : SOURCE[c.selection_source!]}</td>
                  <td>{own.map((a) => a.rater_code).join(', ') || '—'}</td>
                  <td className="right">
                    {!c.started && <Link className="button" to={`/estudios/${campaign.campaign_id}/intentos/${c.case_id}`}>{c.selection_state === 'pending' ? 'Elegir intentos' : 'Cambiar intentos'}</Link>}
                    {(c.started || changed(c)) && <button type="button" onClick={() => { action.clear(); setReplacing(c) }}>Crear versión nueva</button>}
                  </td>
                </tr>
              )
            })}</tbody>
          </DataTable>
          {cases.length > active.length && <details><summary>{cases.length - active.length} versiones sustituidas</summary><ul>{cases.filter((c) => c.status === 'superseded').map((c) => <li key={c.case_id}>{c.video_id}, versión {c.version} → versión {byVideo.get(c.video_id)?.version}</li>)}</ul></details>}
        </>
      )}
      {active.length === 0 && fresh.length === 0 && <div className="notice"><h3>Todavía no hay participantes</h3><p>Abra una carpeta con pares MP4 y CSV para registrarlos.</p></div>}
      {replacing && (
        <ReasonDialog title={`Versión nueva de ${replacing.video_id}`} confirm="Crear versión nueva" busy={action.busy} error={action.error} onClose={() => setReplacing(null)} onConfirm={(reason) => void replace(replacing, reason)}
          description={`${changed(replacing) ? 'Usará el CSV de la carpeta abierta.' : 'Usará la misma segmentación. Tendrá que volver a elegir los intentos no automáticos; la lateralidad se copia.'} Los evaluadores vigentes empezarán de cero en la versión nueva: sus respuestas anteriores se conservan, pero no se copian.`} />
      )}
    </>
  )
}
