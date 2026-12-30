import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { main } from '../../scripts/sync-drive.ts'
import { decode, encode } from '../../netlify/lib/firestore.ts'

let root: string, source: string, remote: string, history: string, report: string
const credentials = ['--env', 'staging', '--project-id', 'test-project', '--api-key', 'secret-key', '--admin-email', 'admin@example.org']
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sync-'))
  source = join(root, 'source')
  remote = join(root, 'videos')
  history = join(root, 'history')
  report = join(root, 'report.json')
  mkdirSync(source)
  vi.stubEnv('HOME', root)
  vi.stubEnv('FAKE_ROOT', root)
  vi.stubEnv('DIANA_ADMIN_PASSWORD', 'secret-password')
  vi.stubEnv('FIRESTORE_EMULATOR_HOST', undefined)
  vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', undefined)
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

function pair(id: string, video = 'video-' + id) {
  writeFileSync(join(source, id + '.mp4'), video)
  writeFileSync(join(source, id + '.csv'),
    'source_id,action,repeat_index,start_sec,end_sec,segment_index,revision\n' + id + ',run,1,0,1,1,r1\n')
}
type Write = {
  update: { name: string; fields: ReturnType<typeof encode> }
  updateTransforms: { fieldPath: string; setToServerValue: string }[]
  updateMask?: { fieldPaths: string[] }
}
function fixture() {
  const commits: Write[][] = [], logs: string[] = []
  const docs = new Map<string, object>()
  const request: typeof fetch = async (input, init) => {
    const url = String(input)
    if (url.includes('signInWithPassword'))
      return Response.json({ idToken: 'secret-token', refreshToken: 'secret-refresh', localId: 'admin' })
    if (url.includes('securetoken')) return Response.json({ id_token: 'secret-token', user_id: 'admin' })
    if (new Headers(init?.headers).get('Authorization') !== 'Bearer secret-token') throw Error()
    if (url.endsWith('/users/admin')) return Response.json({ fields: encode({ role: 'admin', status: 'active' }) })
    const body = JSON.parse(String(init?.body))
    if (url.endsWith(':runQuery')) {
      const id = body.structuredQuery.where.fieldFilter.value.stringValue
      return Response.json([...docs].filter(([key, d]) => key.includes('/materials/') && 'video_id' in d && d.video_id === id)
        .map(([, d]) => ({ document: { fields: encode(d), updateTime: 'v1' } })))
    }
    if (!url.endsWith(':commit')) throw Error()
    commits.push(body.writes)
    for (const { update: { name, fields } } of body.writes as Write[])
      docs.set(name, { ...docs.get(name), ...decode(fields) })
    return Response.json({})
  }
  const run = (...args: string[]) => main(['--source', source, '--remote', remote, '--history', history,
    '--rclone', resolve('tests/sync/fixtures/rclone.mjs'), '--report', report, ...credentials, ...args],
    request, line => logs.push(line))
  return { commits, logs, run, data: () => JSON.parse(readFileSync(report, 'utf8')) }
}

test('default dry run makes no remote or registry writes and hides credentials', async () => {
  pair('a')
  const { run, commits, logs, data } = fixture()
  expect(await run()).toBe(0)
  expect(existsSync(remote)).toBe(false)
  expect(commits).toHaveLength(0)
  expect(data().counts.new).toBe(1)
  expect(JSON.stringify([logs, data()])).not.toMatch(/secret-|admin@/)
  const dir = join(root, '.config/diana-tgmd3')
  expect(statSync(dir).mode & 0o777).toBe(0o700)
  expect(statSync(join(dir, 'session-test-project.json')).mode & 0o777).toBe(0o600)
  expect(await run('--logout')).toBe(0)
  expect(readdirSync(dir)).toEqual([])
})
test('incremental upload, exact creation and patch keys, MD5 fallback', async () => {
  pair('a')
  const { run, commits, data } = fixture()
  expect(await run('--apply')).toBe(0)
  const keys = (w: Write) => [...Object.keys(w.update.fields), ...w.updateTransforms.map(t => t.fieldPath)].sort()
  expect(commits[0]).toHaveLength(2)
  expect(keys(commits[0][0])).toEqual(('material_id video_id status superseded_by video_sha256 csv_sha256 video_size csv_size ' +
    'drive_video_id drive_csv_id segments segmentation_revision pending_skills validation issues sync_state sync_error checked_at created_by created_at updated_at').split(' ').sort())
  expect(keys(commits[0][1])).toEqual('material_id video_id segmentation created_by created_at updated_at'.split(' ').sort())
  for (const w of commits[0]) expect(w.updateTransforms.map(t => t.setToServerValue)).toEqual(['REQUEST_TIME', 'REQUEST_TIME'])
  expect(JSON.stringify(commits)).not.toContain(root)
  pair('b')
  writeFileSync(join(root, 'md5'), '')
  expect(await run('--apply')).toBe(0)
  expect(data().counts).toEqual({ new: 1, unchanged: 1, conflict: 0 })
  expect(data().md5).toHaveLength(4)
  expect(commits[1]).toHaveLength(1)
  expect(keys(commits[1][0])).toEqual('drive_video_id drive_csv_id sync_state sync_error checked_at validation issues updated_at'.split(' ').sort())
  expect(readdirSync(remote)).toHaveLength(4)
})
test('conflict is immutable until explicit version, preserves ID and supersedes atomically', async () => {
  pair('a')
  const { run, commits } = fixture()
  expect(await run('--apply')).toBe(0)
  const old = statSync(join(remote, 'a.mp4')).ino
  pair('a', 'changed')
  expect(await run('--apply')).toBe(2)
  expect(commits).toHaveLength(1)
  expect(readFileSync(join(remote, 'a.mp4'), 'utf8')).toBe('video-a')
  expect(await run('--apply', '--new-version', 'a')).toBe(0)
  const name = 'a.mp4__' + createHash('sha256').update('video-a').digest('hex').slice(0, 12)
  expect(statSync(join(history, name)).ino).toBe(old)
  expect(commits[1]).toHaveLength(3)
  expect(decode(commits[1][2].update.fields)).toEqual({ status: 'superseded', superseded_by: decode(commits[1][0].update.fields).material_id })
})
test('invalid CSV, bad name, orphan, ambiguous casing and duplicate MP4 are rejected', async () => {
  for (const id of ['a', 'b', 'c', 'C', 'd__d', 'z']) pair(id, 'same')
  writeFileSync(join(source, 'z.csv'), 'bad')
  writeFileSync(join(source, 'orphan.mp4'), 'x')
  const { run, data } = fixture()
  expect(await run('--apply', '--no-registry')).toBe(1)
  expect(data().errors).toHaveLength(5)
  expect(existsSync(remote)).toBe(false)
})
test('interrupted upload continues other pairs and resumes without replacing files', async () => {
  pair('a')
  pair('b')
  writeFileSync(join(root, 'fail'), '')
  const { run, data, logs } = fixture()
  expect(await run('--apply')).toBe(1)
  expect(JSON.stringify([logs, data()])).not.toContain('secret-')
  expect(readdirSync(remote)).toHaveLength(3)
  const ino = statSync(join(remote, 'a.mp4')).ino
  expect(await run('--apply')).toBe(0)
  expect(data().transferredBytes).toBe(statSync(join(source, 'a.csv')).size)
  expect(statSync(join(remote, 'a.mp4')).ino).toBe(ino)
  expect(readdirSync(remote)).toHaveLength(4)
})
test('verification failure records error without publishing bad IDs', async () => {
  pair('a')
  writeFileSync(join(root, 'corrupt'), '')
  const { run, commits } = fixture()
  expect(await run('--apply')).toBe(1)
  expect(decode(commits[0][0].update.fields)).toMatchObject({ sync_state: 'error', drive_video_id: null, drive_csv_id: null })
})

test('subsets combine and reject an empty list before any write', async () => {
  for (const id of ['a', 'b', 'c']) pair(id)
  const list = join(root, 'ids.txt')
  const { run, data } = fixture()
  writeFileSync(list, '')
  expect(await run('--apply', '--only-file', list)).toBe(1)
  expect(existsSync(remote)).toBe(false)
  writeFileSync(list, 'b\n')
  expect(await run('--apply', '--only', 'a', '--only-file', list, '--no-registry')).toBe(0)
  expect(data().counts.new).toBe(2)
  expect(readdirSync(remote)).toEqual(['a.csv', 'a.mp4', 'b.csv', 'b.mp4'])
})
test('mixed emulator and live credentials fail before a transfer', async () => {
  pair('a')
  vi.stubEnv('FIRESTORE_EMULATOR_HOST', 'localhost:8080')
  const { run } = fixture()
  expect(await run('--apply')).toBe(1)
  expect(existsSync(remote)).toBe(false)
})
test('reject mismatched hashes, non-UTF8 and excessive CSV size', async () => {
  const { run, data } = fixture()
  for (const id of ['a', 'b', 'c', 'd']) pair(id)
  for (const [id, col] of [['a', 'source_sha256'], ['b', 'video_sha256']]) {
    const path = join(source, id + '.csv')
    writeFileSync(path, readFileSync(path, 'utf8').trim().split('\n').map((s, i) => s + ',' + (i ? '0'.repeat(64) : col)).join('\n'))
  }
  writeFileSync(join(source, 'c.csv'), Buffer.from([255]))
  writeFileSync(join(source, 'd.csv'), Buffer.alloc(2_000_001))
  expect(await run('--apply')).toBe(1)
  expect(data().errors).toHaveLength(4)
  expect(existsSync(remote)).toBe(false)
})
test('an occupied historical destination prevents replacement', async () => {
  const { run } = fixture()
  pair('a')
  expect(await run('--apply')).toBe(0)
  mkdirSync(history)
  const name = 'a.mp4__' + createHash('sha256').update('video-a').digest('hex').slice(0, 12)
  writeFileSync(join(history, name), 'protected')
  pair('a', 'other')
  expect(await run('--apply', '--new-version', 'a')).toBe(1)
  expect(readFileSync(join(history, name), 'utf8')).toBe('protected')
  expect(readFileSync(join(remote, 'a.mp4'), 'utf8')).toBe('video-a')
})
test('free text and local paths in optional CSV fields never reach Firestore', async () => {
  pair('a')
  const { run, commits, logs, data } = fixture()
  writeFileSync(join(source, 'a.csv'),
    'source_id,action,repeat_index,start_sec,end_sec,segment_index,revision,proposal_id,tgmd_scoring_reason\na,run,1,0,1,1,r1,/tmp/private,Example Person\n')
  expect(await run('--apply')).toBe(1)
  expect(commits).toHaveLength(0)
  expect(JSON.stringify([data(), logs])).not.toMatch(/private|Example Person/)
})
