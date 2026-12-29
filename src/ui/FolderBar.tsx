import { useState, type ChangeEvent, type DragEvent } from 'react'
import { canPickDirectory, filesFromDrop } from '../media/folder.ts'
import { useLocalFiles } from '../state/localFiles.ts'
import { Icon } from './Icon.tsx'

/** Selección de carpeta, de archivos sueltos o arrastrando. */
export function FolderBar() {
  const { items, loading, error, load, pick } = useLocalFiles()
  const [over, setOver] = useState(false)
  const picker = canPickDirectory()
  const onInput = (add: boolean) => (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (files.length > 0) void load(files, add)
  }
  const onDrop = async (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    void load(await filesFromDrop(e.dataTransfer), items.length > 0)
  }
  const ready = items.filter((i) => i.ready).length
  const faulty = items.filter((i) => !i.ready)
  return (
    <section className={`folder${items.length === 0 ? ' empty-folder' : ''}${over ? ' over' : ''}`} aria-label="Archivos locales" onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => void onDrop(e)}>
      <div className="folder-main">
        <span className="folder-mark" aria-hidden="true"><Icon name="folder" /></span>
        <div>
          <strong>{loading ? 'Leyendo la carpeta…' : items.length === 0 ? 'Abra la carpeta con los videos y sus CSV' : `${ready} ${ready === 1 ? 'par listo' : 'pares listos'} en esta carpeta`}</strong>
          <p>{items.length === 0 ? 'También puede arrastrarla aquí. Los archivos se leen en este equipo y nunca se envían.' : 'Los archivos permanecen en este equipo.'}</p>
        </div>
        <div className="actions">
          {picker && <button type="button" className={items.length === 0 ? 'primary' : ''} disabled={loading} onClick={() => void pick()}>{items.length === 0 ? 'Abrir carpeta' : 'Cambiar carpeta'}</button>}
          <label className={`button${!picker && items.length === 0 ? ' primary' : ''}`} title={picker ? 'Use esta opción si la anterior no funciona. El navegador puede decir «subir»: los archivos no se suben.' : undefined}>
            {picker ? 'Otra forma de abrir' : 'Abrir carpeta'}
            <input type="file" multiple data-testid="folder-input" disabled={loading} {...{ webkitdirectory: '' }} onChange={onInput(false)} />
          </label>
          <label className="button">Elegir MP4 y CSV
            <input type="file" multiple accept=".mp4,.csv" data-testid="files-input" disabled={loading} onChange={onInput(true)} />
          </label>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {faulty.length > 0 && (
        <details>
          <summary>{faulty.length} {faulty.length === 1 ? 'archivo con incidencias' : 'archivos con incidencias'} (no afectan al resto)</summary>
          <ul>{faulty.map((i) => <li key={i.id}><b>{i.id}</b>: {i.issues.filter((x) => x.severity === 'error').slice(0, 3).map((x) => x.message).join(' ')}</li>)}</ul>
        </details>
      )}
    </section>
  )
}
