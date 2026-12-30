import { createContext, useContext } from 'react'
import type { UserProfile } from '../domain/model.ts'

export type SessionState =
  | { kind: 'loading' }
  | { kind: 'anonymous' }
  /** Cuenta sin perfil o deshabilitada: no puede leer nada más. */
  | { kind: 'blocked'; email: string; uid: string; reason: 'no_profile' | 'disabled' | 'retired' | 'unreachable' }
  | { kind: 'active'; profile: UserProfile }

export interface SessionApi {
  state: SessionState
  signIn(email: string, password: string, remember: boolean): Promise<void>
  signOut(): Promise<void>
  resetPassword(email: string): Promise<void>
  reload(): Promise<void>
}

export const SessionContext = createContext<SessionApi | null>(null)

export function useSession(): SessionApi {
  const value = useContext(SessionContext)
  if (!value) throw new Error('Falta SessionProvider')
  return value
}

/** Perfil del usuario activo. Solo dentro de rutas protegidas. */
export function useProfile(): UserProfile {
  const { state } = useSession()
  if (state.kind !== 'active') throw new Error('Se necesita una sesión activa')
  return state.profile
}
