import { useState } from 'react'
import { useSession } from '../state/session.ts'
import { useAction } from '../state/useAsync.ts'

export function LoginPage() {
  const { signIn, resetPassword } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [sent, setSent] = useState(false)
  const action = useAction()
  return (
    <main className="login">
      <form onSubmit={(e) => { e.preventDefault(); void action.run(() => signIn(email, password, remember)) }}>
        <h1>DIANA <span>Evaluación TGMD-3</span></h1>
        <label className="field">Correo electrónico<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Mantener la sesión en este equipo</label>
        {action.error && <p role="alert">{action.error}</p>}
        <button className="primary" disabled={action.busy}>{action.busy ? 'Un momento…' : 'Ingresar'}</button>
        <button type="button" className="link" disabled={action.busy || !email.includes('@')} onClick={() => void action.run(() => resetPassword(email)).then((ok) => { if (ok) setSent(true) })}>Olvidé mi contraseña</button>
        {!email.includes('@') && <p className="hint">Para recuperarla, escriba antes su correo.</p>}
        {sent && <p role="status">Si la cuenta existe, recibirá un correo para elegir una contraseña nueva.</p>}
      </form>
      <p className="hint">Las cuentas las crea el equipo del proyecto. Los videos permanecen en su equipo.</p>
    </main>
  )
}
