import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { firebaseEnv } from '../firebase/app.ts'
import { forget, memoryOnly, pendingKeys } from '../state/recovery.ts'
import { useOnline } from '../state/online.ts'
import { useProfile, useSession } from '../state/session.ts'
import { Brand } from '../ui/Brand.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { HelpDialog } from '../ui/HelpDialog.tsx'
import { UserMenu } from '../ui/UserMenu.tsx'

export function Layout() {
  const profile = useProfile()
  const { signOut } = useSession()
  const [leaving, setLeaving] = useState(false)
  const [help, setHelp] = useState(false)
  const online = useOnline()
  const { pathname } = useLocation()
  const evaluating = pathname.startsWith('/evaluar/')
  /** Donde se trabaja con video, el encabezado cede altura. */
  const working = evaluating || /^\/estudios\/[^/]+\/(revisar|revisar-individual|intentos)\//.test(pathname)
  const study = pathname.match(/^\/estudios\/[^/]+/)?.[0]
  const manages = profile.role === 'admin'
  const leave = () => (pendingKeys(profile.uid).length + memoryOnly.count > 0 ? setLeaving(true) : void signOut())
  return (
    <>
      <header className={`site${working ? ' compact' : ''}`}>
        <Link to="/" aria-label="DIANA, inicio"><Brand /></Link>
        <nav aria-label="Principal">
          {profile.role === 'rater' && <NavLink to="/evaluaciones" className={evaluating || pathname.startsWith('/descargas/') ? 'active' : undefined}>Mis evaluaciones</NavLink>}
          {(manages || profile.role === 'adjudicator') && <>
            <NavLink to={study ?? '/inicio'}>{manages ? 'Inicio' : 'Revisiones'}</NavLink>
            <NavLink end to="/estudios">Estudios</NavLink>
          </>}
          {profile.role === 'admin' && <NavLink to="/distribucion">Distribución</NavLink>}
          {profile.role === 'admin' && <NavLink to="/usuarios">Usuarios</NavLink>}
          <button type="button" onClick={() => setHelp(true)}>Ayuda</button>
        </nav>
        <div className="site-end">
          {firebaseEnv.environment !== 'production' && <em className="env">{firebaseEnv.environment === 'emulator' ? 'Emulador local' : 'Entorno de pruebas'}</em>}
          <span className={`online${online ? '' : ' off'}`} role="status">{online ? 'En línea' : 'Sin conexión a Internet'}</span>
          <UserMenu onLeave={leave} />
        </div>
      </header>
      <Outlet />
      {help && <HelpDialog role={profile.role} onClose={() => setHelp(false)} />}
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
