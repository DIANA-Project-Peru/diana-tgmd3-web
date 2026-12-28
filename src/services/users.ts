import { createUserWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth'
import { serverTimestamp, writeBatch } from 'firebase/firestore/lite'
import { auth, db, withSecondaryAuth } from '../firebase/app.ts'
import type { Role, UserProfile } from '../domain/model.ts'
import { audit, getOne, list, ref } from './refs.ts'

export const getProfile = (uid: string) => getOne<UserProfile>('users', uid)
export const listUsers = async () => (await list<UserProfile>('users')).sort((a, b) => a.code.localeCompare(b.code))

const randomPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(36).padStart(2, '0')).join('') + 'A1!'

export interface NewUser { email: string; display_name: string; code: string; role: Role }

/**
 * Alta por invitación: crea la cuenta con una contraseña aleatoria que nadie
 * ve, escribe el perfil y envía el correo para que la persona elija la suya.
 */
export async function inviteUser(actor: UserProfile, input: NewUser): Promise<void> {
  const uid = await withSecondaryAuth(async (secondary) => {
    const credential = await createUserWithEmailAndPassword(secondary, input.email, randomPassword())
    await signOut(secondary)
    return credential.user.uid
  })
  await writeProfile(actor, uid, input)
  await sendPasswordResetEmail(auth, input.email)
}

/** Crea el perfil de una cuenta que ya existe en Authentication. */
export async function writeProfile(actor: UserProfile, uid: string, input: NewUser): Promise<void> {
  const batch = writeBatch(db)
  const target = ref('users', uid)
  const audit_ref = audit(batch, actor, 'user_created', target, null, `${input.code} · ${input.role}`)
  batch.set(target, {
    uid, ...input, status: 'active', created_by: actor.uid, created_at: serverTimestamp(), updated_at: serverTimestamp(), audit_ref,
  })
  await batch.commit()
}

export async function updateUser(actor: UserProfile, user: UserProfile, changes: Partial<Pick<UserProfile, 'display_name' | 'code' | 'role' | 'status'>>): Promise<void> {
  const batch = writeBatch(db)
  const target = ref('users', user.uid)
  const audit_ref = audit(batch, actor, 'user_updated', target, null, Object.entries(changes).map(([k, v]) => `${k}: ${v}`).join(' · '))
  batch.update(target, { ...changes, updated_at: serverTimestamp(), audit_ref })
  await batch.commit()
}

export const resendInvite = (email: string) => sendPasswordResetEmail(auth, email)
