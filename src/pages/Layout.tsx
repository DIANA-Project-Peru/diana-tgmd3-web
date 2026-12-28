import { useState } from 'react'
import { NavLink, Outlet, useMatch } from 'react-router-dom'
import { ROLE_LABEL } from '../domain/model.ts'
import { firebaseEnv } from '../firebase/app.ts'
import { forget, memoryOnly, pendingKeys } from '../state/recovery.ts'
import { APP_VERSION } from '../version.ts'
import { useProfile, useSession } from '../state/session.ts'
import { Dialog } from '../ui/Dialog.tsx'

export function Layout() {
  const profile = useProfile()
  const { signOut } = useSession()
  const [leaving, setLeaving] = useState(false)
  const evaluating = useMatch('/evaluar/:id')
  const manages = profile.role === 'admin' || profile.role === 'supervisor'
  const leave = () => (pendingKeys(profile.uid).length + memoryOnly.count > 0 ? setLeaving(true) : void signOut())
  return (
    <>
      <header className="site">
        <strong>DIANA</strong><span title={`Versión ${APP_VERSION}`}>Evaluación TGMD-3 <small>{APP_VERSION}</small></span>
        {firebaseEnv.environment !== 'production' && <em className="env">{firebaseEnv.environment === 'emulator' ? 'Emulador local' : 'Entorno de pruebas'}</em>}
        <nav aria-label="Principal">
          {profile.role === 'rater' && <NavLink to="/evaluaciones" className={evaluating ? 'active' : undefined}>Mis evaluaciones</NavLink>}
          {(manages || profile.role === 'adjudicator') && <NavLink to="/campanas">{manages ? 'Campañas' : 'Adjudicación'}</NavLink>}
          {profile.role === 'admin' && <NavLink to="/usuarios">Usuarios</NavLink>}
        </nav>
        <span className="who">{profile.display_name} · {profile.code} · {ROLE_LABEL[profile.role]}</span>
        <button type="button" onClick={leave}>Cerrar sesión</button>
      </header>
      <Outlet />
      {leaving && (
        <Dialog title="Hay cambios sin guardar en el servidor" onClose={() => setLeaving(false)}>
          <p>Este equipo conserva decisiones que todavía no se pudieron sincronizar. Lo más seguro es volver, abrir la evaluación y esperar a que indique «Guardado».</p>
          <p>Si cierra la sesión y las conserva, quedarán en este navegador, sin video ni nombres, hasta que usted vuelva a ingresar. No las conserve en un equipo compartido.</p>
          <div className="actions">
            <button type="button" className="danger" onClick={() => { for (const k of pendingKeys(profile.uid)) forget(k); void signOut() }}>Borrarlas y salir</button>
            {pendingKeys(profile.uid).length > 0 && <button type="button" onClick={() => void signOut()}>Conservarlas y salir</button>}
            <button type="button" className="primary" onClick={() => setLeaving(false)}>Volver</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
