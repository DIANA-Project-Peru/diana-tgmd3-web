// Cuentas sintéticas para los emuladores. Se niega a actuar fuera de ellos.
const PROJECT = 'demo-diana-tgmd3'
const AUTH = 'http://127.0.0.1:9199'
const DB = `http://127.0.0.1:8180/v1/projects/${PROJECT}/databases/(default)/documents`
const HEADERS = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }
export const PASSWORD = 'demo-1234'
export const USERS = [
  { uid: 'admin1', code: 'ADM01', role: 'admin', display_name: 'Administración Demo' },
  { uid: 'sup1', code: 'SUP01', role: 'supervisor', display_name: 'Supervisión Demo' },
  { uid: 'rater1', code: 'E01', role: 'rater', display_name: 'Evaluador Demo 1' },
  { uid: 'rater2', code: 'E02', role: 'rater', display_name: 'Evaluador Demo 2' },
  { uid: 'rater3', code: 'E05', role: 'rater', display_name: 'Evaluador Demo 3' },
  { uid: 'adj1', code: 'ADJ01', role: 'adjudicator', display_name: 'Adjudicación Demo' },
]

async function call(url, method, body) {
  const response = await fetch(url, { method, headers: HEADERS, body: body && JSON.stringify(body) })
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${await response.text()}`)
  return response.json()
}

/** ¿Hay cuentas en el emulador? Evita borrar un ensayo por error. */
export async function usersExist() {
  const { userInfo = [] } = await call(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, 'POST', {})
  return userInfo.length > 0
}

export async function reset() {
  await call(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, 'DELETE')
  await call(`http://127.0.0.1:8180/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, 'DELETE')
}

export async function seed() {
  const now = new Date().toISOString()
  for (const u of USERS) {
    const email = `${u.uid}@demo.test`
    await call(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`, 'POST', { localId: u.uid, email, password: PASSWORD })
    const text = Object.fromEntries(Object.entries({ ...u, email, status: 'active', created_by: 'seed', audit_ref: 'seed' }).map(([k, v]) => [k, { stringValue: v }]))
    await call(`${DB}/users/${u.uid}`, 'PATCH', { fields: { ...text, created_at: { timestampValue: now }, updated_at: { timestampValue: now } } })
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (await usersExist()) {
    if (!process.argv.includes('--reset')) {
      console.error('El emulador ya tiene cuentas y no se tocó nada. Para borrar TODO y empezar de cero: npm run seed:emulator -- --reset')
      process.exit(1)
    }
    await reset()
  }
  await seed()
  console.log(`Cuentas creadas. Contraseña de todas las cuentas: ${PASSWORD}`)
  for (const u of USERS) console.log(`  ${u.uid}@demo.test  ${u.role}`)
}
