import { useState } from 'react'
import type { Case, Laterality, LateralityAspect, LateralitySource, LateralityValue } from '../domain/model.ts'
import { ASPECT_LABEL, lateralityErrors, lateralityOf, SOURCE_LABEL, valueLabel } from '../domain/tgmd3/laterality.ts'
import { DataTable } from './DataTable.tsx'
import { Dialog } from './Dialog.tsx'

const VALUES: LateralityValue[] = ['unknown', 'right', 'left', 'not_established']
const SOURCES: LateralitySource[] = ['unknown', 'original_record', 'documented_observation']

export function LateralityDialog({ value: c, busy, error, onSave, onClose }: { value: Case; busy: boolean; error: string | null; onSave: (l: Laterality) => void; onClose: () => void }) {
  const [form, setForm] = useState<Laterality>(lateralityOf(c))
  const errors = lateralityErrors(form)
  const change = (aspect: LateralityAspect, value: LateralityValue) =>
    setForm({ ...form, [aspect]: value, ...(value === 'unknown' ? { [`${aspect}_source`]: 'unknown' } : {}) })
  return (
    <Dialog title={`Lateralidad de ${c.video_id}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (errors.length === 0) onSave(form) }}>
        <p>Registre solo lo que conste en la ficha o en una observación documentada. No la deduzca de estos videos. «Sin registro» no es lo mismo que «no establecida», que significa que se comprobó y no hay una preferencia definida.</p>
        <DataTable><thead><tr><th>Aspecto</th><th>Valor</th><th>Fuente</th></tr></thead>
          <tbody>{(['hand', 'foot', 'direction'] as const).map((a) => (
            <tr key={a}><td>{ASPECT_LABEL[a]}</td>
              <td><select aria-label={ASPECT_LABEL[a]} value={form[a]} onChange={(e) => change(a, e.target.value as LateralityValue)}>{VALUES.map((v) => <option key={v} value={v}>{valueLabel(a, v)}</option>)}</select></td>
              <td><select aria-label={`Fuente: ${ASPECT_LABEL[a]}`} value={form[`${a}_source`]} disabled={form[a] === 'unknown'} onChange={(e) => setForm({ ...form, [`${a}_source`]: e.target.value as LateralitySource })}>{SOURCES.map((v) => <option key={v} value={v}>{SOURCE_LABEL[v]}</option>)}</select></td></tr>
          ))}</tbody></DataTable>
        <label className="field">Nota (sin datos que identifiquen al participante)<textarea maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        {errors.map((e) => <p key={e} className="todo-list">{e}</p>)}
        {error && <p role="alert">{error}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancelar</button><button className="primary" disabled={busy || errors.length > 0}>Guardar lateralidad</button></div>
      </form>
    </Dialog>
  )
}
