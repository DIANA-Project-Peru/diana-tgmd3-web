import { useState } from 'react'
import { decisionsNeeded } from '../domain/cases/selection.ts'
import type { LocalItem } from '../media/inventory.ts'
import { SearchField } from './SearchField.tsx'

type Kind = 'all' | 'direct' | 'extra'
const KINDS: Record<Kind, string> = { all: 'Todos', direct: 'Directos', extra: 'Con intentos por elegir' }

/** Elige qué participantes de la carpeta entran en la campaña. */
export function SubsetPicker({ items, busy, onRegister }: { items: LocalItem[]; busy: string; onRegister: (items: LocalItem[]) => void }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [kind, setKind] = useState<Kind>('all')
  const [search, setSearch] = useState('')
  const rows = items.map((i) => ({ item: i, choices: decisionsNeeded(i.segmentation!.segments).length }))
  const visible = rows.filter((r) => (kind === 'all' || (kind === 'extra') === r.choices > 0) && r.item.id.toLowerCase().includes(search.trim().toLowerCase()))
  const selected = items.filter((i) => chosen.has(i.id))
  const allVisible = visible.length > 0 && visible.every((r) => chosen.has(r.item.id))
  const toggle = (ids: string[], on: boolean) => { const next = new Set(chosen); for (const id of ids) if (on) next.add(id); else next.delete(id); setChosen(next) }
  return (
    <section className="panel" aria-label="Registrar participantes">
      <div className="panel-head"><div><h3>{items.length} {items.length === 1 ? 'participante nuevo' : 'participantes nuevos'} en la carpeta</h3>
      <p>Elija cuáles entran en esta campaña; no hace falta separar los archivos. Se guardan el código, las huellas y los tiempos: ni el video ni el CSV se envían.</p></div></div>
      <div className="toolbar">
        <div className="chips" role="group" aria-label="Tipo de segmentación">{(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>{KINDS[k]} ({k === 'all' ? rows.length : rows.filter((r) => (k === 'extra') === r.choices > 0).length})</button>)}</div>
        <SearchField label="Buscar en la carpeta" placeholder="Buscar código" value={search} onChange={setSearch} />
        <button type="button" disabled={visible.length === 0} onClick={() => toggle(visible.map((r) => r.item.id), !allVisible)}>{allVisible ? 'Quitar los visibles' : 'Marcar los visibles'}</button>
        <span className="spacer" />
        <button type="button" className="primary" disabled={selected.length === 0 || busy !== ''} onClick={() => onRegister(selected)}>{busy || `Registrar ${selected.length}`}</button>
      </div>
      <div className="subset">
        {visible.map(({ item, choices }) => (
          <label key={item.id} className="check"><input type="checkbox" checked={chosen.has(item.id)} onChange={(e) => toggle([item.id], e.target.checked)} /> <b>{item.id}</b>
            <small>{item.segmentation!.segments.length} segmentos{choices > 0 ? ` · ${choices} por elegir` : ''}</small></label>
        ))}
        {visible.length === 0 && <p className="muted">Ningún participante coincide.</p>}
      </div>
    </section>
  )
}
