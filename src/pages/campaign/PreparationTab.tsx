import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Case } from '../../domain/model.ts'
import { getCatalog } from '../../domain/tgmd3/catalog.ts'
import { ASPECT_LABEL, lateralityOf, valueLabel } from '../../domain/tgmd3/laterality.ts'
import { decisionsNeeded, segmentsOf } from '../../domain/cases/selection.ts'
import { recordLaterality } from '../../services/cases.ts'
import { useProfile } from '../../state/session.ts'
import { useAction } from '../../state/useAsync.ts'
import { Badge } from '../../ui/Badge.tsx'
import { DataTable } from '../../ui/DataTable.tsx'
import { LateralityDialog } from '../../ui/LateralityDialog.tsx'
import type { CampaignData } from '../CampaignPage.tsx'

/** Lo que dirección debe cerrar antes de que alguien puntúe. */
export function PreparationTab({ data: { campaign, cases }, reload }: { data: CampaignData; reload: () => Promise<void> }) {
  const profile = useProfile()
  const action = useAction()
  const [editing, setEditing] = useState<Case | null>(null)
  const [show, setShow] = useState<'pending' | 'all'>('pending')
  const names = new Map(getCatalog(campaign.catalog_version).skills.map((s) => [s.id, s.name_es]))
  const active = cases.filter((c) => c.status === 'active')
  const withChoice = active.map((c) => ({ c, skills: decisionsNeeded(c.segments, campaign.catalog_version) })).filter((x) => x.skills.length > 0)
  const pending = withChoice.filter((x) => x.c.selection_state === 'pending')
  const count = (rows: typeof withChoice) => rows.reduce((n, x) => n + x.skills.length, 0)
  const [total, open] = [count(withChoice), count(pending)]
  const rows = show === 'pending' ? pending : withChoice
  return (
    <>
      <h2>Intentos adicionales</h2>
      {total === 0 ? <p className="muted">Todos los participantes tienen exactamente dos intentos elegibles por habilidad.</p> : (
        <>
          <div className="toolbar">
            <progress max={total} value={total - open} aria-label="Selecciones confirmadas" />
            <span data-testid="selection-progress">{total - open} de {total} selecciones confirmadas ({Math.round(((total - open) / total) * 100)} %)</span>
            <div className="chips" role="group" aria-label="Mostrar">
              <button type="button" aria-pressed={show === 'pending'} onClick={() => setShow('pending')}>Pendientes ({pending.length})</button>
              <button type="button" aria-pressed={show === 'all'} onClick={() => setShow('all')}>Todos ({withChoice.length})</button>
            </div>
            <span className="spacer" />
            {pending.length > 0 && <Link className="button primary" to={`/campanas/${campaign.campaign_id}/intentos/${pending[0].c.case_id}`}>Elegir intentos: empezar</Link>}
          </div>
          {rows.length === 0 ? <p className="muted">No quedan selecciones pendientes.</p> : (
            <DataTable>
              <thead><tr><th>Participante</th><th>Habilidades por decidir</th><th>Estado</th><th /></tr></thead>
              <tbody>{rows.map(({ c, skills }) => (
                <tr key={c.case_id}><td><b>{c.video_id}</b></td>
                  <td>{skills.map((s) => `${names.get(s)} (${segmentsOf(c.segments, s).length})`).join(', ')}</td>
                  <td><Badge tone={c.started ? 'info' : c.selection_state === 'confirmed' ? 'ok' : 'wait'}>{c.started ? 'Congelada: ya se está evaluando' : c.selection_state === 'confirmed' ? 'Confirmada' : 'Pendiente'}</Badge></td>
                  <td className="right">{!c.started && <Link className="button" to={`/campanas/${campaign.campaign_id}/intentos/${c.case_id}`}>{c.selection_state === 'pending' ? 'Elegir intentos' : 'Cambiar intentos'}</Link>}</td></tr>
              ))}</tbody>
            </DataTable>
          )}
        </>
      )}
      <h2>Lateralidad</h2>
      <p className="hint">12 de los 50 criterios nombran la mano, el pie o el lado preferido. Regístrela antes de que empiece la evaluación: después queda fija y corregirla exige una versión nueva del caso. Si no consta, déjela «sin registro».</p>
      <DataTable>
        <thead><tr><th>Participante</th>{(['hand', 'foot', 'direction'] as const).map((a) => <th key={a}>{ASPECT_LABEL[a]}</th>)}<th /></tr></thead>
        <tbody>{active.map((c) => {
          const l = lateralityOf(c)
          return (
            <tr key={c.case_id}><td><b>{c.video_id}</b></td>
              {(['hand', 'foot', 'direction'] as const).map((a) => <td key={a} className={l[a] === 'unknown' ? 'muted' : ''}>{valueLabel(a, l[a])}</td>)}
              <td className="right">{c.started ? <span className="muted">Congelada</span> : <button type="button" onClick={() => { action.clear(); setEditing(c) }}>Registrar</button>}</td></tr>
          )
        })}</tbody>
      </DataTable>
      {editing && <LateralityDialog value={editing} busy={action.busy} error={action.error} onClose={() => setEditing(null)} onSave={(l) => void action.run(async () => { await recordLaterality(profile, editing, l); setEditing(null); await reload() })} />}
    </>
  )
}
