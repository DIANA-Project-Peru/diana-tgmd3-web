import { useEffect, useRef, useState } from 'react'
import { ROLE_LABEL } from '../domain/model.ts'
import { firebaseEnv } from '../firebase/app.ts'
import { useProfile, useSession } from '../state/session.ts'
import { useAction } from '../state/useAsync.ts'
import { APP_VERSION } from '../version.ts'
import { Icon } from './Icon.tsx'

const ENVIRONMENT = { emulator: 'Emulador local', staging: 'Pruebas', production: 'Producción' }

/** Quién está conectado, con qué rol, y qué versión usa. */
export function UserMenu({ onLeave }: { onLeave: () => void }) {
  const profile = useProfile()
  const { resetPassword } = useSession()
  const action = useAction()
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); document.removeEventListener('keydown', key) }
  }, [open])
  const initials = profile.display_name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div className="menu" ref={root}>
      <button type="button" aria-expanded={open} aria-label={`Menú de ${profile.display_name}`} data-testid="user-menu" onClick={() => { setSent(false); action.clear(); setOpen(!open) }}>
        <span className="avatar" aria-hidden="true">{initials}</span><span><span>{profile.display_name}</span><small>{profile.code} · {ROLE_LABEL[profile.role]}</small></span><Icon name="chevron" />
      </button>
      {open && (
        <div className="menu-panel">
          <strong>{profile.display_name}</strong><br /><small className="muted">{profile.email}</small>
          <dl><dt>Código</dt><dd>{profile.code}</dd><dt>Rol</dt><dd>{ROLE_LABEL[profile.role]}</dd><dt>Versión</dt><dd>{APP_VERSION}</dd><dt>Entorno</dt><dd>{ENVIRONMENT[firebaseEnv.environment]}</dd></dl>
          {sent && <p role="status" className="hint">Le enviamos un correo para elegir una contraseña nueva.</p>}
          {action.error && <p role="alert">{action.error}</p>}
          <button type="button" disabled={action.busy || sent} onClick={() => void action.run(() => resetPassword(profile.email)).then((ok) => { if (ok) setSent(true) })}><Icon name="lock" />Cambiar contraseña</button>
          <button type="button" onClick={() => { setOpen(false); onLeave() }}>Cerrar sesión</button>
        </div>
      )}
    </div>
  )
}
