import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { browserLocalPersistence, browserSessionPersistence, onAuthStateChanged, sendPasswordResetEmail, setPersistence, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth'
import { ROLES } from '../domain/model.ts'
import { auth } from '../firebase/app.ts'
import { getProfile } from '../services/users.ts'
import { SessionContext, type SessionApi, type SessionState } from './session.ts'

async function resolve(user: User): Promise<SessionState> {
  const base = { kind: 'blocked' as const, email: user.email ?? '', uid: user.uid }
  try {
    const profile = await getProfile(user.uid)
    if (!profile) return { ...base, reason: 'no_profile' }
    if (!ROLES.includes(profile.role)) return { ...base, reason: 'retired' }
    return profile.status === 'active' ? { kind: 'active', profile } : { ...base, reason: 'disabled' }
  } catch {
    return { ...base, reason: 'unreachable' }
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ kind: 'loading' })

  useEffect(() => {
    let current = 0
    return onAuthStateChanged(auth, async (user) => {
      const turn = ++current
      const next: SessionState = user ? await resolve(user) : { kind: 'anonymous' }
      if (turn === current) setState(next)
    })
  }, [])

  const reload = useCallback(async () => { if (auth.currentUser) setState(await resolve(auth.currentUser)) }, [])

  const api = useMemo<SessionApi>(() => ({
    state,
    reload,
    async signIn(email, password, remember) {
      await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence)
      await signInWithEmailAndPassword(auth, email.trim(), password)
    },
    signOut: () => signOut(auth),
    resetPassword: (email) => sendPasswordResetEmail(auth, email.trim()),
  }), [state, reload])

  return <SessionContext value={api}>{children}</SessionContext>
}
