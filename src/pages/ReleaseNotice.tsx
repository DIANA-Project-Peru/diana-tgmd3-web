import { useCallback, useState } from 'react'
import type { Assignment } from '../domain/model.ts'
import type { Release } from '../domain/distribution/types.ts'
import { formatBytes } from '../drive/downloads.ts'
import { fingerprint } from '../media/fingerprint.ts'
import { sha256Hex } from '../media/inventory.ts'
import { listMyLocalReports, listMyReleases, reportLocal } from '../services/releases.ts'
import { useLocalFiles } from '../state/localFiles.ts'
import { pendingKeys } from '../state/recovery.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Dialog } from '../ui/Dialog.tsx'

interface Candidate { release: Release; video_id: string; bytes: number; blocked: string }
const OPEN = new Set(['assigned', 'in_progress', 'reopened'])

/**
 * Aviso persistente cuando el administrador autoriza borrar copias locales.
 * Nada se borra sin confirmación, y antes de borrar se vuelve a comprobar todo:
 * que el archivo es el registrado (huella), que no hay evaluaciones del mismo
 * participante abiertas o reabiertas en ningún lote y que no quedan cambios sin
 * sincronizar en este equipo.
 */
export function ReleaseNotice({ assignments }: { assignments: Assignment[] }) {
  const profile = useProfile()
  const files = useLocalFiles()
  const action = useAction()
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState('')
  const state = useAsync(useCallback(async () => {
    const [releases, reports] = await Promise.all([listMyReleases(profile.uid), listMyLocalReports(profile.uid)])
    return { releases, reports }
  }, [profile.uid]))
  if (!state.data || state.data.releases.length === 0) return null
  const gone = new Set(state.data.reports.map((r) => r.video_id))
  const unsynced = pendingKeys(profile.uid)
  const candidates: Candidate[] = state.data.releases.flatMap((release) => release.video_ids.filter((v) => !gone.has(v)).map((video_id) => {
    const item = files.find(video_id)
    const reopened = assignments.some((a) => a.video_id === video_id && OPEN.has(a.status))
    const dirty = unsynced.some((k) => k.includes(`__${video_id}__`))
    const blocked = reopened ? 'Tiene una evaluación abierta o reabierta: todavía lo necesita.' : dirty ? 'Hay cambios sin sincronizar en este equipo.' : ''
    return { release, video_id, bytes: (item?.video?.size ?? 0) + (item?.csv?.size ?? 0), blocked }
  }))
  const present = candidates.filter((c) => files.find(c.video_id))
  const ready = present.filter((c) => !c.blocked)
  if (candidates.length === 0) return null
  const writable = files.folder !== null && files.access === 'granted'

  const free = () => action.run(async () => {
    const dir = files.folder!
    let deleted = 0
    const skipped: string[] = []
    for (const c of ready) {
      const item = files.find(c.video_id)!
      const names = [item.video?.name, item.csv?.name]
      // Solo se borran los archivos exactos de DIANA, en la carpeta principal, con la huella registrada.
      try {
        const video = await (await dir.getFileHandle(`${c.video_id}.mp4`)).getFile()
        const csv = await (await dir.getFileHandle(`${c.video_id}.csv`)).getFile()
        if (names[0] !== video.name || names[1] !== csv.name) throw new Error('otra carpeta')
        const [vsha, csha] = await Promise.all([fingerprint(video, () => {}, new AbortController().signal), csv.arrayBuffer().then(sha256Hex)])
        if (vsha !== c.release.video_sha256[c.video_id] || csha !== c.release.csv_sha256[c.video_id]) { skipped.push(`${c.video_id}: los archivos no coinciden con los registrados`); continue }
        await dir.removeEntry(`${c.video_id}.mp4`)
        await dir.removeEntry(`${c.video_id}.csv`)
        const still = await dir.getFileHandle(`${c.video_id}.mp4`).then(() => true, () => false) || await dir.getFileHandle(`${c.video_id}.csv`).then(() => true, () => false)
        if (still) { skipped.push(`${c.video_id}: el navegador no confirmó el borrado`); continue }
        await reportLocal(profile.uid, c.video_id, c.release.release_id, 'deleted_verified')
        deleted += 1
      } catch {
        skipped.push(`${c.video_id}: no está en la carpeta principal elegida`)
      }
    }
    await files.refresh()
    setResult(`Se liberaron ${deleted} participantes.${skipped.length ? ` No se borraron: ${skipped.join('; ')}.` : ''}`)
    await state.reload()
  })

  const manual = (c: Candidate) => action.run(async () => {
    await reportLocal(profile.uid, c.video_id, c.release.release_id, 'deleted_manual')
    await state.reload()
  })

  return (
    <section className="notice release" aria-label="Liberar espacio">
      <strong>Puede liberar espacio en su equipo</strong>
      <p>Las evaluaciones de {[...new Set(candidates.map((c) => c.release.lot_id ?? c.release.campaign_id))].join(', ')} han sido recibidas y el administrador ha autorizado la eliminación de los archivos locales.</p>
      <p>Material disponible para eliminar: {present.length} {present.length === 1 ? 'video y su CSV' : 'videos y sus CSV'}. Espacio recuperable estimado: {formatBytes(present.reduce((a, c) => a + c.bytes, 0))}.{present.length < candidates.length && ` Otros ${candidates.length - present.length} no se encuentran en la carpeta abierta.`}</p>
      {result && <p role="status">{result}</p>}
      <div className="actions">
        <button type="button" onClick={() => setOpen(true)}>Ver archivos</button>
        {writable && <button type="button" className="primary" disabled={ready.length === 0 || action.busy} onClick={() => { if (window.confirm(`Se borrarán de esta carpeta ${ready.length * 2} archivos (${ready.length} participantes). Las evaluaciones enviadas no se ven afectadas y el material sigue en el repositorio de DIANA. ¿Borrar?`)) void free() }}>Liberar espacio</button>}
      </div>
      {action.error && <p role="alert">{action.error}</p>}
      {open && (
        <Dialog title="Archivos que puede borrar" onClose={() => setOpen(false)}>
          {!writable && <p>Este navegador no tiene permiso para borrar en la carpeta. Borre a mano los archivos de la lista (ambos, MP4 y CSV) y confirme cada uno. DIANA lo registrará como «borrado manual», que nadie comprobó.</p>}
          <ul className="todo-list">{candidates.map((c) => (
            <li key={`${c.release.release_id}/${c.video_id}`}>
              <b>{c.video_id}</b> · {c.video_id}.mp4 y {c.video_id}.csv{c.bytes > 0 && ` · ${formatBytes(c.bytes)}`}
              {c.blocked ? <small className="tone bad"> · {c.blocked}</small> : !writable && <button type="button" className="link" onClick={() => void manual(c)}> Confirmo que los borré</button>}
            </li>
          ))}</ul>
        </Dialog>
      )}
    </section>
  )
}
