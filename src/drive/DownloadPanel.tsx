import { useState } from 'react'
import type { DownloadAccessResponse, DownloadItem } from '../domain/distribution/types.ts'
import { canPickDirectory } from '../media/folder.ts'
import { useLocalFiles } from '../state/localFiles.ts'
import { useAction } from '../state/useAsync.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Icon } from '../ui/Icon.tsx'
import { Metrics } from '../ui/Metrics.tsx'
import { callApi } from './api.ts'
import { useDrive } from './driveContext.ts'
import { formatBytes, formatEta } from './downloads.ts'
import { driveConfig } from './google.ts'
import { isLocal, localState } from './localState.ts'

export interface DownloadRow { case_id: string; video_id: string; size: number; video_sha256: string; csv_sha256: string; pending: boolean }

/**
 * Descarga de materiales para quien evalúa o revisa. Las filas llegan en orden
 * de prioridad (lo que está en curso primero) y solo incluyen lo autorizado.
 */
export function DownloadPanel({ rows, selected, onSelected, title = 'Archivos de evaluación' }: { rows: DownloadRow[]; selected: ReadonlySet<string>; onSelected?: (ids: Set<string>) => void; title?: string }) {
  const files = useLocalFiles()
  const drive = useDrive()
  const action = useAction()
  const [manual, setManual] = useState<DownloadItem[] | null>(null)
  const config = driveConfig()
  const writable = canPickDirectory()
  const state = (r: DownloadRow) => localState(files, r, drive.queue.get(r.case_id))
  const here = rows.filter((r) => isLocal(state(r)))
  const missing = rows.filter((r) => r.pending && ['absent', 'partial', 'unchecked', 'error', 'conflict'].includes(state(r).kind))
  const pendingBytes = missing.reduce((a, r) => a + r.size, 0)
  const jobs = drive.items.filter((i) => ['queued', 'authorizing', 'checking', 'downloading'].includes(i.phase))
  const total = jobs.reduce((a, i) => a + i.total, 0)
  const done = jobs.reduce((a, i) => a + i.bytes, 0)
  const speed = jobs.reduce((a, i) => a + i.speed, 0)
  const failed = drive.items.filter((i) => i.phase === 'error')
  const linked = drive.status?.email
  const configured = drive.status?.configured && config.enabled
  const folderReady = files.folder !== null && files.access === 'granted'

  const start = (list: DownloadRow[], replace = false) => action.run(async () => {
    if (!drive.authorized) await drive.authorize()
    drive.queue.enqueue(list.map((r) => ({ case_id: r.case_id, video_id: r.video_id, size: r.size })), { replace })
    onSelected?.(new Set())
  })
  const chosen = rows.filter((r) => selected.has(r.case_id))
  const manualLinks = (list: DownloadRow[]) => action.run(async () => {
    const response = await callApi<DownloadAccessResponse>('download-access', { case_ids: list.slice(0, 10).map((r) => r.case_id) })
    setManual(response.items)
  })

  return (
    <section className="panel downloads" aria-label={title}>
      <div className="panel-head">
        <div><h2>{title}</h2><p>Descargue solo los participantes con los que va a trabajar. Los videos van directamente de Google Drive a su carpeta y se comprueban con su huella SHA-256.</p></div>
        <div className="actions">
          {folderReady && <button type="button" onClick={() => void files.refresh()}>Volver a leer la carpeta</button>}
          {files.folder && files.access === 'prompt' && <button type="button" className="primary" onClick={() => void action.run(files.reconnect)}>Reconectar carpeta «{files.folder.name}»</button>}
          {writable && <button type="button" onClick={() => void action.run(files.chooseFolder)}><Icon name="folder" />{files.folder ? 'Cambiar carpeta' : 'Elegir carpeta DIANA'}</button>}
        </div>
      </div>
      <Metrics items={[
        ['Disponibles en este equipo', folderReady || files.items.length > 0 ? here.length : 'Sin comprobar'],
        ['Pendientes de descarga', missing.length],
        ['Tamaño pendiente', formatBytes(pendingBytes)],
        ['Carpeta', files.folder ? files.folder.name : files.items.length > 0 ? 'Abierta (solo lectura)' : 'Sin elegir'],
      ]} />

      {drive.status === null ? <p className="muted" role="status">Comprobando la conexión con Google Drive…</p>
        : !configured ? (
          <div className="notice"><strong>La descarga desde Google Drive no está disponible en este entorno</strong><p>Puede seguir trabajando como hasta ahora: copie los videos y sus CSV en una carpeta de este equipo y ábrala con «Abrir carpeta».</p></div>
        ) : (
          <ol className="steps" aria-label="Preparación">
            <li className={linked ? 'done' : 'current'}>
              <b>Cuenta de Google</b>
              {linked ? <span>Vinculada: {linked}. <button type="button" className="link" onClick={() => void action.run(drive.link)}>Cambiar</button></span>
                : <span>Vincule la cuenta de Google que el administrador registró para usted. <button type="button" className="primary" onClick={() => void action.run(drive.link)}>Vincular cuenta de Google</button></span>}
            </li>
            <li className={folderReady ? 'done' : linked ? 'current' : ''}>
              <b>Carpeta DIANA</b>
              {folderReady ? <span>«{files.folder!.name}». Los archivos se guardan aquí, uno junto a otro.</span>
                : writable ? <span>Elija o cree una carpeta, por ejemplo «Documentos/DIANA». El navegador le pedirá permiso para guardar en ella.</span>
                  : <span>Este navegador no puede guardar directamente en una carpeta. Use Chrome o Edge, o descargue cada participante desde Google Drive y luego ábralo con «Abrir carpeta».</span>}
            </li>
          </ol>
        )}

      {configured && linked && (
        <div className="toolbar">
          {writable && folderReady ? <>
            <button type="button" className="primary" disabled={missing.length === 0 || action.busy} onClick={() => void start(missing.slice(0, 5))}><Icon name="download" />Descargar próximos {Math.min(5, missing.length) || 5}</button>
            {missing.length > 5 && <button type="button" disabled={action.busy} onClick={() => void start(missing.slice(0, 10))}>Próximos {Math.min(10, missing.length)}</button>}
            <button type="button" disabled={missing.length === 0 || action.busy} onClick={() => { if (window.confirm(`Se descargarán ${missing.length} participantes (${formatBytes(pendingBytes)}). Compruebe que tiene espacio suficiente en el disco. ¿Continuar?`)) void start(missing) }}>Todos los pendientes ({formatBytes(pendingBytes)})</button>
            {chosen.length > 0 && <button type="button" disabled={action.busy} onClick={() => void start(chosen)}>Descargar seleccionados ({chosen.length} · {formatBytes(chosen.reduce((a, r) => a + r.size, 0))})</button>}
            {failed.length > 0 && <button type="button" onClick={() => void start(rows.filter((r) => failed.some((f) => f.case_id === r.case_id)))}>Reintentar fallidas ({failed.length})</button>}
          </> : !writable && <button type="button" disabled={missing.length === 0 || action.busy} onClick={() => void manualLinks(chosen.length ? chosen : missing)}>Ver enlaces de descarga en Google Drive</button>}
        </div>
      )}

      {jobs.length > 0 && (
        <div className="transfer" role="status" aria-live="polite">
          <span><b>{jobs.length} {jobs.length === 1 ? 'participante' : 'participantes'} en curso</b> · {formatBytes(done)} de {formatBytes(total)}{speed > 0 && ` · ${formatBytes(speed)}/s · quedan ${formatEta(total - done, speed)}`}</span>
          <progress max={Math.max(1, total)} value={done} aria-label="Avance de las descargas" />
          <button type="button" onClick={() => drive.queue.cancelAll()}>Cancelar todas</button>
        </div>
      )}
      {action.error && <p role="alert" className="form-error">{action.error}</p>}
      {drive.statusError && configured === false && <p className="hint">{drive.statusError}</p>}
      {manual && (
        <Dialog title="Descarga manual desde Google Drive" onClose={() => setManual(null)}>
          <p>Abra cada enlace con la cuenta de Google vinculada y descargue el archivo. Guarde los dos archivos de cada participante en la misma carpeta, sin cambiarles el nombre. Después ábrala con «Abrir carpeta»: la aplicación comprobará las huellas. Mientras no la abra, DIANA no puede saber si la descarga terminó.</p>
          <ul className="todo-list">{manual.map((m) => <li key={m.case_id}><b>{m.video_id}</b>{m.ok && m.video && m.csv ? <> · <a href={`https://drive.google.com/file/d/${m.video.file_id}/view`} target="_blank" rel="noopener noreferrer">video ({formatBytes(m.video.size)})</a> · <a href={`https://drive.google.com/file/d/${m.csv.file_id}/view`} target="_blank" rel="noopener noreferrer">CSV</a></> : <> · {m.error}</>}</li>)}</ul>
        </Dialog>
      )}
    </section>
  )
}
