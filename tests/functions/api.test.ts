import { generateKeyPairSync } from 'node:crypto'
import { expect, test, vi } from 'vitest'
import { configProblem } from '../../netlify/lib/api.ts'
import { createAccessPlanHandler } from '../../netlify/lib/plan.ts'
import { createAccessRunHandler } from '../../netlify/lib/run.ts'
import { createDriveLinkHandler, createDriveStatusHandler } from '../../netlify/lib/links.ts'
import { createDownloadAccessHandler } from '../../netlify/lib/download.ts'
import { encode, decode } from '../../netlify/lib/firestore.ts'
import { MAX_DOWNLOAD_BATCH } from '../../src/domain/distribution/types.ts'
import type { AccessJob, DriveGrant } from '../../src/domain/distribution/types.ts'

const key = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString()
const cloud = {
  DIANA_FUNCTIONS_ENV: 'production',
  FIREBASE_PROJECT_ID: 'real-id',
  FIREBASE_WEB_API_KEY: 'web',
  GOOGLE_OAUTH_CLIENT_ID: 'client',
  GOOGLE_SA_EMAIL: 'sa',
  GOOGLE_SA_PRIVATE_KEY: key.replaceAll('\n', '\\n'),
}
const local = {
  ...cloud,
  DIANA_FUNCTIONS_ENV: 'emulator',
  FIREBASE_PROJECT_ID: 'demo-app',
  FIRESTORE_EMULATOR_HOST: 'localhost:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  GOOGLE_API_BASE: 'http://localhost:4320',
  GOOGLE_TOKENINFO_URL: 'http://localhost:4320/tokeninfo',
  GOOGLE_TOKEN_URL: 'http://localhost:4320/token',
}
test('configuration keeps emulator and live endpoints separate', () => {
  expect(configProblem(cloud)).toBeUndefined()
  expect(configProblem(local)).toBeUndefined()
  for (const e of [
    {},
    { ...local, FIRESTORE_EMULATOR_HOST: '' },
    { ...local, FIREBASE_PROJECT_ID: 'live' },
    { ...local, GOOGLE_TOKEN_URL: 'https://localhost.evil.org/token' },
    { ...local, GOOGLE_API_BASE: 'http://127.0.0.1@bad.org' },
    { ...cloud, FIREBASE_PROJECT_ID: 'demo-foo' },
    { ...cloud, FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' },
    { ...cloud, DIANA_FUNCTIONS_ENV: 'staging', GOOGLE_TOKENINFO_URL: 'https://oauth2.googleapis.com/tokeninfo' },
  ])
    expect(configProblem(e)).toBeTruthy()
})
const email = 'user@example.org'
const linked = { uid: 'u', google_email: email, google_sub: 'sub', state: 'linked', linked_at: 'time' }
const material = {
  material_id: 'v__abc_def',
  video_id: 'v',
  drive_video_id: 'mp4',
  drive_csv_id: 'csv',
  validation: 'valid',
  video_size: 20,
  csv_size: 5,
  video_sha256: 'abc',
  csv_sha256: 'def',
}
const grant: DriveGrant = {
  grant_id: 'u__mp4',
  uid: 'u',
  file_id: 'mp4',
  kind: 'video',
  google_email: email,
  state: 'active',
  permission_id: 'owned',
  material_id: material.material_id,
  video_id: 'v',
  updated_at: '',
  error: '',
  reasons: ['assignment:c__u'],
}
const assignment = { video_id: 'v', video_sha256: 'abc', csv_sha256: 'def', case_id: 'c', assignment_id: 'c__u', rater_uid: 'u', status: 'assigned', campaign_id: 'main' }
const factories = {
  link: createDriveLinkHandler,
  status: createDriveStatusHandler,
  plan: createAccessPlanHandler,
  run: createAccessRunHandler,
  download: createDownloadAccessHandler,
}
function fixture(admin = false) {
  const docs = new Map<string, object>([
    ['users/u', { uid: 'u', role: 'rater', status: 'active', code: 'R1' }],
    ['users/admin', { uid: 'admin', role: 'admin', status: 'active', code: 'A' }],
    ['drive_links/u', linked],
    ['materials/' + material.material_id, material],
    ['assignments/c__u', assignment],
    [
      'cases/c',
      { case_id: 'c', status: 'active', video_id: 'v', campaign_id: 'main', video_sha256: 'abc', csv_sha256: 'def' },
    ],
  ])
  const root = 'projects/demo-app/databases/(default)/documents/'
  const versions = new Map<string, string>()
  const version = (p: string) => versions.get(p) ?? 'initial'
  const raw = (p: string) => ({ name: root + p, fields: encode(docs.get(p)!), updateTime: version(p) })
  const permissions = new Map<string, string>()
  const info = { sub: 'sub', email, aud: 'client', email_verified: 'true', expires_in: 300 }
  let time = Date.now()
  const state = {
    projections: new Map<string, string[]>(),
    reads: 0,
    writes: 0,
    creates: 0,
    deletes: 0,
    exchanges: 0,
    invalid: false,
    limit: 0,
    permanent: '',
    confirm: false,
    trashed: false,
    size: 20,
    delay: 0,
    conflict: false,
  }
  const json = Response.json.bind(Response)
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input)),
      path = url.pathname
    const method = init?.method
    if (path === '/token') {
      state.exchanges++
      return json({ access_token: 'secret-service-token', expires_in: 3600 })
    }
    const body = JSON.parse(String(init?.body ?? '{}'))
    if (path.endsWith('accounts:lookup'))
      return state.invalid ? json({}, { status: 400 }) : json({ users: [{ localId: admin ? 'admin' : 'u' }] })
    if (path === '/tokeninfo') return json(info)
    if (path.startsWith('/v1/')) {
      const p = path.split('/documents')[1]
      if (p === ':beginTransaction') return json({ transaction: 'transaction' })
      if (p === ':rollback') return json({})
      if (p === ':runQuery') {
        const q = body.structuredQuery
        const fields = q.select?.fields.map((f: { fieldPath: string }) => f.fieldPath)
        if (fields) state.projections.set(q.from[0].collectionId, fields)
        const paths = [...docs.keys()]
          .filter(
            (k) =>
              k.startsWith(q.from[0].collectionId + '/') &&
              (!q.where || raw(k).fields[q.where.fieldFilter.field.fieldPath] &&
                JSON.stringify(raw(k).fields[q.where.fieldFilter.field.fieldPath]) === JSON.stringify(q.where.fieldFilter.value)) &&
              (!q.startAt || root + k > q.startAt.values[0].referenceValue),
          )
          .sort()
        state.reads += Math.max(1, Math.min(paths.length, q.limit))
        return json(paths.slice(0, q.limit).map((k) => {
          const document = raw(k)
          if (fields) for (const field of Object.keys(document.fields))
            if (!fields.includes(field)) delete document.fields[field]
          return { document }
        }))
      }
      if (p === ':batchGet') state.reads += body.documents.length
      if (p === ':batchGet')
        return json(
          body.documents.map((name: string) =>
            docs.has(name.slice(root.length)) ? { found: raw(name.slice(root.length)) } : { missing: name },
          ),
        )
      if (p === ':commit') {
        if (state.conflict) return json({}, { status: 409 })
        const writeResults = []
        for (const w of body.writes) {
          const k = (w.update?.name ?? w.delete).slice(root.length)
          if (
            (w.currentDocument?.updateTime && version(k) !== w.currentDocument.updateTime) ||
            (w.currentDocument?.exists === false && docs.has(k))
          )
            return json({}, { status: 409 })
          if (w.delete) docs.delete(k)
          else docs.set(k, { ...(w.updateMask ? docs.get(k) : {}), ...decode(w.update.fields) })
          const updateTime = 't' + ++state.writes
          versions.set(k, updateTime)
          writeResults.push({ updateTime })
        }
        return json({ writeResults })
      }
      state.reads++
      return docs.has(p.slice(1)) ? json(raw(p.slice(1))) : json({}, { status: 404 })
    }
    if (path.startsWith('/drive/v3/files/')) {
      if (url.searchParams.get('supportsAllDrives') !== 'true' || url.searchParams.has('alt')) throw Error()
      const [id, manage, pid] = path.split('/').slice(4)
      if (!manage) return json({ id, size: id === 'mp4' ? state.size : 5, trashed: state.trashed, parents: ['folder'] })
      if (state.limit > 0) {
        state.limit--
        return json({ error: { errors: [{ reason: 'userRateLimitExceeded' }] } }, { status: 403 })
      }
      if (id === state.permanent) return json({}, { status: 404 })
      if (method === 'DELETE') {
        state.deletes++
        permissions.delete(id)
        return json({}, { status: 404 })
      }
      if (pid) return state.confirm ? json({ id: pid }) : json({}, { status: 404 })
      if (method === 'POST') {
        if (
          url.searchParams.get('sendNotificationEmail') !== 'false' ||
          body.role !== 'reader' ||
          body.emailAddress !== email
        )
          throw Error()
        time += state.delay
        state.creates++
        permissions.set(id, 'owned')
        return json({ id: 'owned' })
      }
      return json({
        permissions: permissions.has(id)
          ? [{ type: 'user', role: 'reader', emailAddress: email, id: permissions.get(id) }]
          : [],
      })
    }
    throw Error()
  }
  const deps = { env: { ...local, DRIVE_FOLDER_ID: '' }, fetch, now: () => time }
  const handlers = {
    link: factories.link(deps),
    status: factories.status(deps),
    plan: factories.plan(deps),
    run: factories.run(deps),
    download: factories.download(deps),
  }
  async function call(name: keyof typeof handlers, data: unknown = {}, token = 'secret-firebase-token') {
    const get = name === 'status'
    const r = await handlers[name](
      new Request('http://localhost', {
        method: get ? 'GET' : 'POST',
        headers: { authorization: 'Bearer ' + token },
        body: get ? undefined : typeof data === 'string' ? data : JSON.stringify(data),
      }),
    )
    expect(r.headers.get('Cache-Control')).toBe('no-store')
    return { status: r.status, ...(await r.json()) }
  }
  const job = async () => ({ job_id: (await call('plan')).job_id })
  return {
    state,
    call,
    docs,
    job,
    info,
    permissions,
    deps,
    advance: (ms: number) => {
      time += ms
    },
  }
}
test('unconfigured endpoints fail closed and status reports unavailable', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    for (const [name, create] of Object.entries(factories)) {
      const r = await create({ ...fixture().deps, env: {} })(new Request('http://localhost'))
      expect(r.status).toBe(name === 'status' ? 200 : 503)
      if (name === 'status') expect(await r.json()).toEqual({ ok: true, configured: false, link: null })
    }
  } finally {
    log.mockRestore()
  }
})
test('missing and invalid tokens, missing profile, disabled and retired roles', async () => {
  const { state, docs, call } = fixture()
  expect((await call('status', {}, '')).status).toBe(401)
  state.invalid = true
  expect((await call('status')).status).toBe(401)
  state.invalid = false
  docs.delete('users/u')
  expect((await call('status')).status).toBe(403)
  for (const user of [
    { role: 'rater', status: 'disabled' },
    { role: 'supervisor', status: 'active' },
  ]) {
    docs.set('users/u', { uid: 'u', ...user })
    for (const endpoint of Object.keys(factories) as (keyof typeof factories)[])
      expect((await call(endpoint)).status).toBe(403)
  }
})
test('role gates and body validation', async () => {
  const { call, deps } = fixture()
  for (const name of ['plan', 'run'] as const) expect((await call(name)).status).toBe(403)
  expect((await fixture(true).call('download')).status).toBe(403)
  for (const body of ['{', 'null', 'x'.repeat(65537)]) expect((await call('link', body)).status).toBe(400)
  expect((await factories.link(deps)(new Request('http://localhost'))).status).toBe(400)
})
test.each([{ aud: 'other' }, { email_verified: 'false' }, { expires_in: 0 }, { sub: '' }])(
  'reject bad Google claims %o',
  async (change) => {
    const { info, call, state } = fixture()
    Object.assign(info, change)
    expect((await call('link', { access_token: 'google' })).status).toBe(401)
    expect(state.writes).toBe(0)
  },
)
test.each([
  { google_email: email.toUpperCase(), google_sub: 'z' },
  { google_email: 'other@example.org', google_sub: 'sub' },
])('duplicate account %o', async (other) => {
  const { call, docs } = fixture()
  docs.set('drive_links/b', { ...linked, uid: 'b', ...other })
  expect((await call('link', { access_token: 'google' })).status).toBe(409)
})
test('link, status, replace email, unlink and keep external grants intact', async () => {
  const { call, info, docs } = fixture()
  docs.delete('drive_links/u')
  const body = { access_token: 'secret-google-token' }
  expect((await call('link', body)).link).toEqual({ google_email: email })
  expect((await call('status')).link).toEqual({ google_email: email })
  docs.set('drive_grants/u__mp4', grant)
  docs.set('drive_grants/u__csv', { ...grant, grant_id: 'u__csv', state: 'external' })
  info.email = 'changed@example.org'
  expect((await call('link', body)).status).toBe(200)
  expect(docs.get('drive_grants/u__mp4')).toMatchObject({ state: 'pending_revoke' })
  docs.set('drive_grants/u__mp4', { ...grant, google_email: info.email })
  expect((await call('link', { unlink: true })).link).toBeNull()
  expect((await call('status')).link).toBeNull()
  expect(docs.get('drive_grants/u__mp4')).toMatchObject({ state: 'pending_revoke' })
  expect(docs.get('drive_grants/u__csv')).toMatchObject({ state: 'external' })
  expect(JSON.stringify([...docs])).not.toContain(body.access_token)
})
test('dry run returns redacted operations without writes', async () => {
  const { call, state } = fixture(true)
  const r = await call('plan', { dry_run: true })
  expect(r.summary.grant).toBe(2)
  expect(state.projections.get('cases')).toEqual(['case_id', 'campaign_id', 'video_id', 'video_sha256', 'csv_sha256', 'status'])
  expect(state.projections.size).toBe(4)
  expect(r.preview).toHaveLength(2)
  expect(JSON.stringify(r)).not.toContain(email)
  expect(state.writes).toBe(0)
})
test('active lease and precondition race', async () => {
  const { job, call, docs, state } = fixture(true)
  const id = await job()
  state.conflict = true
  expect((await call('run', id)).status).toBe(409)
  state.conflict = false
  Object.assign(docs.get('access_jobs/' + id.job_id)!, { lease_until: new Date(Date.now() + 60000).toISOString() })
  expect((await call('run', id)).status).toBe(409)
})
test('budget, 60-op chunk, completion and replay', async () => {
  const { call, job, docs, state } = fixture(true)
  const id = await job()
  const data = docs.get('access_jobs/' + id.job_id) as AccessJob
  for (let i = 1; i < 32; i++) {
    const v = 'v' + i,
      m = v + '__abc_def'
    docs.set('cases/' + v, { ...docs.get('cases/c'), case_id: v, video_id: v })
    docs.set('assignments/' + v + '__u', { ...assignment, case_id: v, assignment_id: v + '__u' })
    docs.set('materials/' + m, { ...material, material_id: m, video_id: v, drive_video_id: v, drive_csv_id: 'csv' + v })
  }
  expect(data.ops.length).toBe(2)
  const full = await job()
  for (let i = 0; i < 1000; i++) docs.set('users/extra' + i, { uid: 'extra' + i })
  state.reads = 0
  state.delay = 40000
  expect(await call('run', full)).toMatchObject({ state: 'running', next: 1 })
  state.delay = 0
  expect(await call('run', full)).toMatchObject({ state: 'running', next: 61 })
  for (let i = 0; i < 2; i++) expect(await call('run', full)).toMatchObject({ state: 'done', next: 64, applied: 64 })
  expect(state.creates).toBe(64)
  expect(state.reads).toBeLessThanOrEqual(64 * 7 + 4 * 2)
})
test('rate limit stops at same operation then resumes', async () => {
  const { state, call, job } = fixture(true)
  const id = await job()
  state.limit = 4
  expect(await call('run', id)).toMatchObject({ state: 'running', next: 0, failed: 0 })
  expect(await call('run', id)).toMatchObject({ state: 'done', next: 2 })
  expect(state.creates).toBe(2)
})
test.each([true, false])('delete 404 followed by confirmation, still present=%s', async (confirm) => {
  const { docs, state, call, job } = fixture(true)
  docs.set('drive_grants/u__mp4', grant)
  docs.delete('assignments/c__u')
  state.confirm = confirm
  expect(await call('run', await job())).toMatchObject({ state: 'done', failed: Number(confirm) })
  expect(state.deletes).toBe(1)
  expect(docs.get('drive_grants/u__mp4')).toMatchObject({ state: confirm ? 'pending_revoke' : 'revoked' })
})
test('permanent failure records and advances', async () => {
  const { state, docs, call, job } = fixture(true)
  state.permanent = 'mp4'
  const r = await call('run', await job())
  expect(r).toMatchObject({ next: 2, failed: 1, applied: 1, errors: [{ index: 0 }] })
  expect(docs.get('drive_grants/u__mp4')).toMatchObject({ state: 'error' })
})
test('withdrawal after plan prevents stale grants', async () => {
  const { state, docs, call, job } = fixture(true)
  const id = await job()
  docs.delete('assignments/c__u')
  expect((await call('run', id)).state).toBe('done')
  expect(state.creates).toBe(0)
})
const batch = { case_ids: ['c'] }
test.each(['foreign', 'withdrawn', 'reviewer', 'trashed', 'size', 'folder', 'invalid'])(
  'no permission for %s',
  async (mode) => {
    const { call, state, docs, deps } = fixture()
    if (mode === 'foreign') docs.set('assignments/c__u', { ...assignment, rater_uid: 'someone' })
    if (mode === 'withdrawn') docs.set('assignments/c__u', { ...assignment, status: 'withdrawn' })
    if (mode === 'reviewer') docs.set('users/u', { uid: 'u', role: 'adjudicator', status: 'active' })
    if (mode === 'trashed') state.trashed = true
    if (mode === 'size') state.size++
    if (mode === 'folder') deps.env.DRIVE_FOLDER_ID = 'elsewhere'
    if (mode === 'invalid') docs.set('materials/' + material.material_id, { ...material, validation: 'invalid' })
    const r = await call('download', batch)
    expect(r.items[0].ok).toBe(false)
    if (mode === 'foreign') expect(r.items[0].error).toBe('No tiene asignado este participante.')
    expect(state.creates).toBe(0)
  },
)
test('batch bounds, unsafe ids and unlinked', async () => {
  const { docs, call } = fixture()
  for (const case_ids of [[], ['../users'], Array(MAX_DOWNLOAD_BATCH + 1).fill('c')])
    expect((await call('download', { case_ids })).status).toBe(400)
  docs.delete('drive_links/u')
  expect((await call('download', batch)).status).toBe(422)
})
test('deduplication, item errors, file integrity and idempotent grants', async () => {
  const { call, state, docs } = fixture()
  const r = await call('download', { case_ids: ['c', 'bad', 'c'] })
  expect(r.items).toHaveLength(2)
  expect(r.items[0]).toMatchObject({
    ok: true,
    video: { name: 'v.mp4', file_id: 'mp4', size: 20, sha256: 'abc' },
    csv: { name: 'v.csv', file_id: 'csv', size: 5, sha256: 'def' },
  })
  expect(r.items[1].ok).toBe(false)
  expect((await call('download', batch)).items[0].ok).toBe(true)
  expect(state.creates).toBe(2)
  expect(state.exchanges).toBe(1)
  expect(docs.get('drive_grants/u__csv')).toMatchObject({ state: 'active', reasons: ['assignment:c__u'] })
})
test('reviewer access records an existing external permission', async () => {
  const { call, docs, permissions, state } = fixture()
  docs.set('users/u', { uid: 'u', status: 'active', role: 'adjudicator', code: 'R' })
  docs.delete('assignments/c__u')
  permissions.set('mp4', 'outside')
  expect((await call('download', batch)).items[0].ok).toBe(true)
  expect(docs.get('drive_grants/u__mp4')).toMatchObject({
    state: 'external',
    permission_id: null,
    reasons: ['review:c'],
  })
  expect(state.creates).toBe(1)
})
test('no secrets in logs or failure response', async () => {
  const spies = (['error', 'warn', 'log', 'info', 'debug'] as const).map((k) =>
    vi.spyOn(console, k).mockImplementation(() => {}),
  )
  try {
    const { deps } = fixture()
    deps.fetch = async () => {
      throw Error('secret-firebase-token secret-google-token ' + key)
    }
    const r = await factories.link(deps)(
      new Request('http://localhost', {
        method: 'POST',
        headers: { authorization: 'Bearer secret-firebase-token' },
        body: JSON.stringify({ access_token: 'secret-google-token' }),
      }),
    )
    expect(r.status).toBe(503)
    expect(JSON.stringify(spies.map((s) => s.mock.calls)) + (await r.text())).not.toMatch(/secret-|PRIVATE KEY/)
  } finally {
    for (const s of spies) s.mockRestore()
  }
})
test('paged planning reads assignments beyond the first 200 documents', async () => {
  const { call, docs } = fixture(true)
  for (let i = 0; i < 201; i++)
    docs.set('assignments/a' + i, { ...assignment, assignment_id: 'a' + i, status: 'withdrawn' })
  expect((await call('plan', { dry_run: true })).summary.grant).toBe(2)
})
test('service token is refreshed one minute before expiry', async () => {
  const { call, state, advance } = fixture()
  await call('download', batch)
  advance(3539000)
  await call('download', batch)
  expect(state.exchanges).toBe(1)
  advance(1000)
  await call('download', batch)
  expect(state.exchanges).toBe(2)
})
test('failed old-email revocation cannot lose the permission id', async () => {
  const { call, docs, job, state } = fixture(true)
  docs.set('drive_grants/u__mp4', { ...grant, google_email: 'old@example.org', state: 'pending_revoke' })
  state.confirm = true
  expect(await call('run', await job())).toMatchObject({ failed: 2, applied: 1 })
  expect(docs.get('drive_grants/u__mp4')).toMatchObject({
    state: 'pending_revoke',
    permission_id: 'owned',
    google_email: 'old@example.org',
  })
})
test('link changed during metadata checks prevents grant', async () => {
  const { deps, docs, state } = fixture()
  const fetch = deps.fetch
  deps.fetch = async (url, init) => {
    if (String(url).includes('/drive/v3/')) docs.delete('drive_links/u')
    return fetch(url, init)
  }
  const r = await factories.download(deps)(
    new Request('http://localhost', {
      method: 'POST',
      headers: { authorization: 'Bearer user' },
      body: JSON.stringify(batch),
    }),
  )
  expect((await r.json()).items[0].ok).toBe(false)
  expect(state.creates).toBe(0)
})
test('Firestore dates and nested typed fields', () => {
  const values = { code: '001', ok: true, n: -9, real: 1.25, list: [{ value: null }] }
  expect(decode({ ...encode(values), at: { timestampValue: '2025-01-01T00:00:00Z' } })).toEqual({
    ...values,
    at: '2025-01-01T00:00:00.000Z',
  })
})
test('the file lease remains held until the grant commit resolves', async () => {
  const { deps } = fixture()
  const events: string[] = []
  const fetch = deps.fetch
  deps.fetch = async (url, init) => {
    if (String(url).endsWith(':rollback')) events.push('rollback')
    if (String(url).endsWith(':commit')) {
      const write = JSON.parse(String(init?.body)).writes[0]
      if (write.delete) events.push('release')
      if (write.update?.name.includes('/drive_grants/')) {
        await new Promise((resolve) => setImmediate(resolve))
        const response = await fetch(url, init)
        events.push('saved')
        return response
      }
    }
    return fetch(url, init)
  }
  const response = await factories.download(deps)(
    new Request('http://localhost', {
      method: 'POST',
      headers: { authorization: 'Bearer user' },
      body: JSON.stringify(batch),
    }),
  )
  expect((await response.json()).items[0].ok).toBe(true)
  expect(events).toEqual(['saved', 'release', 'saved', 'release'])
})

test.each(['rater', 'adjudicator'])('restored %s access cancels a pending revoke', async (role) => {
  const { docs, job, call, state } = fixture(true)
  docs.set('users/u', { uid: 'u', status: 'disabled', role })
  docs.delete('assignments/c__u')
  docs.set('drive_grants/u__mp4', { ...grant, reasons: role === 'rater' ? grant.reasons : ['review:c'] })
  const id = await job()
  docs.set('users/u', { uid: 'u', status: 'active', role })
  if (role === 'rater') docs.set('assignments/d__u', { ...assignment, case_id: 'd', assignment_id: 'd__u' })
  expect(await call('run', id)).toMatchObject({ applied: 1, failed: 0 })
  expect(state.deletes).toBe(0)
})
test('admin cannot grant material invalidated after planning', async () => {
  const { docs, job, call, state } = fixture(true)
  const id = await job()
  docs.set('materials/' + material.material_id, { ...material, validation: 'invalid' })
  expect(await call('run', id)).toMatchObject({ failed: 2 })
  expect(state.creates).toBe(0)
})
test('a revoke reads only this rater’s assignments and ignores withdrawals', async () => {
  const { docs, job, call, state } = fixture(true)
  docs.set('drive_grants/u__mp4', grant)
  docs.set('assignments/c__u', { ...assignment, status: 'withdrawn' })
  const id = await job()
  for (let i = 0; i < 500; i++)
    docs.set('assignments/c__other' + i, { ...assignment, rater_uid: 'other' + i })
  state.reads = 0
  expect(await call('run', id)).toMatchObject({ applied: 1, failed: 0 })
  expect(state.deletes).toBe(1)
  expect(state.reads).toBe(7)
})
