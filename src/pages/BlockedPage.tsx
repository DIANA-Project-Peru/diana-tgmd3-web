import { useSession } from '../state/session.ts'

export function BlockedPage() {
  const { state, signOut, reload } = useSession()
  if (state.kind !== 'blocked') return null
  return (
    <main className="login">
      <div className="login-card">
        <img src="/marca/logo-diana.png" alt="DIANA Annotation Tool" width="416" height="243" />
        <h1>{state.reason === 'unreachable' ? 'Sin conexión con el servidor' : 'Cuenta no habilitada'}</h1>
        <p className="muted">{state.reason === 'no_profile' ? 'La cuenta existe, pero todavía no tiene un perfil en el proyecto. Pida a un administrador que la habilite.'
          : state.reason === 'retired' ? 'El rol anterior ya no está disponible. Pida al administrador que le asigne un rol nuevo.'
          : state.reason === 'disabled' ? 'Un administrador deshabilitó esta cuenta. Sus evaluaciones se conservan.'
          : 'No se pudo leer su perfil. Compruebe la conexión a Internet.'}</p>
        <p className="muted">{state.email}{state.reason === 'no_profile' && <><br />Identificador: <code>{state.uid}</code></>}</p>
        <div className="actions left"><button type="button" className="primary" onClick={() => void reload()}>Volver a comprobar</button><button type="button" onClick={() => void signOut()}>Cerrar sesión</button></div>
      </div>
    </main>
  )
}
