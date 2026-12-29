import { useState } from 'react'
import { useSession } from '../state/session.ts'
import { useAction } from '../state/useAsync.ts'
import { PRODUCT } from '../ui/Brand.tsx'
import { Icon } from '../ui/Icon.tsx'

export function LoginPage() {
  const { signIn, resetPassword } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [visible, setVisible] = useState(false)
  const [sent, setSent] = useState(false)
  const action = useAction()
  return (
    <main className="login">
      <form className="login-card" onSubmit={(e) => { e.preventDefault(); setSent(false); void action.run(() => signIn(email, password, remember)) }}>
        <img src="/marca/logo-diana.png" alt="DIANA Annotation Tool" width="416" height="243" />
        <h1>{PRODUCT}</h1>
        <p>Acceda a sus evaluaciones motoras</p>
        <label className="field">Correo electrónico<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <div className="password">
          <label className="field">Contraseña<input type={visible ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button type="button" aria-pressed={visible} title="Mostrar u ocultar lo que escribe" onClick={() => setVisible(!visible)}>{visible ? 'Ocultar' : 'Mostrar'}</button>
        </div>
        <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Mantener la sesión en este equipo</label>
        {action.error && <p role="alert" className="form-error">{action.error}</p>}
        <button className="primary" disabled={action.busy}>{action.busy ? 'Un momento…' : 'Iniciar sesión'}</button>
        <button type="button" className="link" disabled={action.busy} onClick={() => void action.run(async () => { if (!email.includes('@')) throw new Error('Escriba primero su correo electrónico.'); await resetPassword(email) }).then((ok) => { if (ok) setSent(true) })}>Olvidé mi contraseña</button>
        {sent && <p role="status" className="form-ok">Si la cuenta existe, recibirá un correo para elegir una contraseña nueva.</p>}
      </form>
      <p className="login-note"><Icon name="lock" />Los videos permanecen en su equipo. Las cuentas las crea el equipo del proyecto.</p>
    </main>
  )
}
