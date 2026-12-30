import { useState } from 'react'
import { ROLE_LABEL, ROLES, type Role, type UserProfile } from '../domain/model.ts'
import { inviteUser, listUsers, resendInvite, updateUser, writeProfile } from '../services/users.ts'
import { useProfile } from '../state/session.ts'
import { useAction, useAsync } from '../state/useAsync.ts'
import { Async } from '../ui/Async.tsx'
import { Badge } from '../ui/Badge.tsx'
import { DataTable } from '../ui/DataTable.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { SearchField } from '../ui/SearchField.tsx'

const CODE = '[A-Za-z0-9_\\-]{2,20}'

function accessOf(user: UserProfile) {
  return ROLES.includes(user.role) ? user.status : 'disabled'
}

export function UsersPage() {
  const me = useProfile()
  const state = useAsync(listUsers)
  const action = useAction()
  const [adding, setAdding] = useState(false)
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<Role | ''>('')
  const [access, setAccess] = useState<'all' | UserProfile['status']>('all')
  const change = (user: UserProfile, changes: Parameters<typeof updateUser>[2]) => void action.run(async () => { await updateUser(me, user, changes); await state.reload() })
  return (
    <main className="page">
      <div className="page-head"><div><h1>Usuarios</h1><p>Las cuentas se crean por invitación. Cada persona elige su contraseña desde un correo.</p></div><button type="button" className="primary" onClick={() => { setMessage(''); action.clear(); setAdding(true) }}>Invitar usuario</button></div>
      {message && <p className="notice done" role="status">{message}</p>}
      {action.error && !adding && <p role="alert">{action.error}</p>}
      <Async state={state}>{(users) => {
        const text = search.trim().toLowerCase()
        const matching = users.filter((u) => (!role || u.role === role) && `${u.code} ${u.display_name} ${u.email}`.toLowerCase().includes(text))
        const count = (k: typeof access) => (k === 'all' ? matching : matching.filter((u) => accessOf(u) === k)).length
        const rows = access === 'all' ? matching : matching.filter((u) => accessOf(u) === access)
        return (
        <>
          <div className="filters">
            <div className="field grow">Buscar<SearchField label="Buscar usuario" placeholder="Código, persona o dirección" value={search} onChange={setSearch} /></div>
            <label className="field">Filtrar por rol<select value={role} onChange={(e) => setRole(e.target.value as Role | '')}><option value="">Todos los roles</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
          </div>
          <div className="chips" role="group" aria-label="Acceso">{([['all', 'Todos'], ['active', 'Con acceso'], ['disabled', 'Sin acceso']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={access === k} onClick={() => setAccess(k)}>{label} ({count(k)})</button>)}</div>
          <DataTable>
            <thead><tr><th>Código</th><th>Nombre</th><th>Correo</th><th>Rol</th><th>Acceso</th><th /></tr></thead>
            <tbody>{rows.map((u) => (
              <tr key={u.uid}>
                <td><b>{u.code}</b></td><td>{u.display_name}{u.uid === me.uid && <small> · usted</small>}</td><td>{u.email}</td>
                <td>{u.uid === me.uid ? ROLE_LABEL[u.role] : (
                  <select aria-label={`Rol de ${u.code}`} value={u.role} disabled={action.busy} onChange={(e) => { const role = e.target.value as Role; if (window.confirm(`¿Cambiar el rol de ${u.code} a ${ROLE_LABEL[role]}?`)) change(u, { role }) }}>{!ROLES.includes(u.role) && <option disabled value={u.role}>Reasignar rol</option>}{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
                )}</td>
                <td><Badge tone={accessOf(u) === 'active' ? 'ok' : 'pending'}>{!ROLES.includes(u.role) ? 'Sin rol válido' : u.status === 'active' ? 'Habilitado' : 'Deshabilitado'}</Badge></td>
                <td className="right">
                  <button type="button" disabled={action.busy || !ROLES.includes(u.role)} onClick={() => void action.run(() => resendInvite(u.email)).then((ok) => { if (ok) setMessage(`Se envió a ${u.email} un correo para elegir contraseña.`) })}>Enviar correo de acceso</button>
                  {u.uid !== me.uid && ROLES.includes(u.role) && <button type="button" disabled={action.busy} onClick={() => { if (window.confirm(u.status === 'active' ? `¿Deshabilitar a ${u.code}? Dejará de poder leer y guardar de inmediato. Sus evaluaciones se conservan.` : `¿Habilitar a ${u.code}?`)) change(u, { status: u.status === 'active' ? 'disabled' : 'active' }) }}>{u.status === 'active' ? 'Deshabilitar' : 'Habilitar'}</button>}
                </td>
              </tr>
            ))}{rows.length === 0 && <tr><td colSpan={6} className="muted">Ningún usuario coincide con los filtros.</td></tr>}</tbody>
          </DataTable>
          <p className="hint">El código identifica al usuario en las exportaciones. No dé el rol de administrador o revisor a quien aún evalúa: esos roles leen evaluaciones enviadas.</p>
          {adding && <Invite taken={users.map((u) => u.code.toLowerCase())} onClose={() => setAdding(false)} onDone={(text) => { setAdding(false); setMessage(text); void state.reload() }} />}
        </>
        )
      }}</Async>
    </main>
  )
}

function Invite({ taken, onClose, onDone }: { taken: string[]; onClose: () => void; onDone: (message: string) => void }) {
  const me = useProfile()
  const action = useAction()
  const [form, setForm] = useState({ display_name: '', email: '', code: '', role: 'rater' as Role })
  const [uid, setUid] = useState('')
  const repeated = taken.includes(form.code.toLowerCase())
  return (
    <Dialog title="Invitar usuario" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void action.run(() => (uid.trim() ? writeProfile(me, uid.trim(), { ...form, email: form.email.trim() }) : inviteUser(me, { ...form, email: form.email.trim() }))).then((ok) => { if (ok) onDone(uid.trim() ? `${form.code} quedó habilitado.` : `Se invitó a ${form.email}. Recibirá un correo para elegir su contraseña.`) }) }}>
        <label className="field">Nombre<input required maxLength={80} value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} /></label>
        <label className="field">Correo electrónico<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label className="field">Código<input required pattern={CODE} title="De 2 a 20 letras, números, guion o guion bajo" placeholder="E01" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
        {repeated && <p role="alert">Ese código ya está en uso.</p>}
        <label className="field">Rol<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
        <details><summary>La cuenta ya existe en Firebase</summary><label className="field">Identificador (UID)<input value={uid} onChange={(e) => setUid(e.target.value)} /></label><p className="hint">Úselo si la persona ve «Cuenta no habilitada» o si una invitación quedó a medias.</p></details>
        {action.error && <p role="alert">{action.error}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancelar</button><button className="primary" disabled={action.busy || repeated}>{uid.trim() ? 'Habilitar cuenta' : 'Invitar'}</button></div>
      </form>
    </Dialog>
  )
}
