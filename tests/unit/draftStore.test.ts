import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { applyPatch, DraftStore, type Draft, type Patch, type Transport } from '../../src/state/draftStore.ts'

const empty = (): Draft => ({ decisions: {}, evidence: {}, notes: {} })
class Network extends Error {}

class FakeServer implements Transport {
  draft = empty()
  writes: Patch[] = []
  fail: Error | null = null
  gate: Promise<void> | null = null
  commitThenFail = false
  async transact(decide: (s: Draft) => Patch | null) {
    if (this.gate) await this.gate
    if (this.fail) throw this.fail
    const read = this.draft
    const patch = decide(read)
    if (patch) { this.draft = applyPatch(read, patch); this.writes.push(patch) }
    if (this.commitThenFail) { this.commitThenFail = false; throw new Network('corte') }
    return read
  }
  isNetworkError = (e: unknown) => e instanceof Network || (e as { code?: string }).code === 'timeout'
  message = (e: unknown) => (e as Error).message
}
const memory = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }
const make = (server: FakeServer, storage = memory(), online = true) =>
  new DraftStore({ initial: server.draft, transport: server, storage, storageKey: 'k', isOnline: () => online })
const D = (key: string, value: string | null) => [{ field: 'decisions' as const, key, value }]

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

test('agrupa cambios y solo dice «Guardado» tras la confirmación', async () => {
  const server = new FakeServer(); const storage = memory(); const s = make(server, storage)
  s.set(D('a', '1')); s.set(D('b', '0'))
  expect(s.getSnapshot()).toMatchObject({ status: 'pending', pendingCount: 2, draft: { decisions: { a: '1', b: '0' } } })
  expect(storage.m.size).toBe(1)
  await vi.advanceTimersByTimeAsync(700)
  expect(server.writes).toHaveLength(1)
  expect(s.getSnapshot()).toMatchObject({ status: 'saved', pendingCount: 0 })
  expect(storage.m.size).toBe(0)
})

test('sin conexión conserva, reintenta y sincroniza', async () => {
  const server = new FakeServer(); server.fail = new Network('x'); const s = make(server)
  s.set(D('a', '1'))
  await vi.advanceTimersByTimeAsync(700)
  expect(s.getSnapshot()).toMatchObject({ status: 'offline', pendingCount: 1 })
  server.fail = null
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.getSnapshot().status).toBe('saved')
  expect(server.draft.decisions).toEqual({ a: '1' })
})

test('cerrar el navegador sin conexión no pierde decisiones', async () => {
  const server = new FakeServer(); server.fail = new Network('x'); const storage = memory()
  const s = make(server, storage); s.set(D('a', '1')); await vi.advanceTimersByTimeAsync(700); s.close()
  server.fail = null
  const reopened = make(server, storage)
  expect(reopened.getSnapshot().draft.decisions).toEqual({ a: '1' })
  reopened.start(); await vi.advanceTimersByTimeAsync(0)
  expect(server.draft.decisions).toEqual({ a: '1' })
  expect(storage.m.size).toBe(0)
})

test('otra sesión en la misma casilla produce conflicto y no sobrescribe', async () => {
  const server = new FakeServer(); const s = make(server)
  s.set([...D('a', '1'), ...D('b', '1')])
  server.draft = applyPatch(server.draft, D('a', '0'))
  await vi.advanceTimersByTimeAsync(700)
  const snap = s.getSnapshot()
  expect(snap.status).toBe('conflict')
  expect(snap.conflicts).toEqual([{ field: 'decisions', key: 'a', mine: '1', theirs: '0' }])
  expect(server.draft.decisions).toEqual({ a: '0' })
  s.resolve('theirs', snap.conflicts[0]); await vi.advanceTimersByTimeAsync(0)
  expect(server.draft.decisions).toEqual({ a: '0', b: '1' })
  expect(s.getSnapshot().status).toBe('saved')
})

test('conflicto resuelto a favor de mi valor', async () => {
  const server = new FakeServer(); const s = make(server)
  s.set(D('a', '1')); server.draft = applyPatch(server.draft, D('a', '0'))
  await vi.advanceTimersByTimeAsync(700)
  s.resolve('mine', s.getSnapshot().conflicts[0]); await vi.advanceTimersByTimeAsync(0)
  expect(server.draft.decisions).toEqual({ a: '1' })
})

test('casillas distintas de dos sesiones se combinan', async () => {
  const server = new FakeServer(); const s = make(server)
  s.set(D('a', '1')); server.draft = applyPatch(server.draft, D('z', '0'))
  await vi.advanceTimersByTimeAsync(700)
  expect(s.getSnapshot().draft.decisions).toEqual({ a: '1', z: '0' })
})

test('una escritura confirmada cuya respuesta se perdió no genera un falso conflicto', async () => {
  const server = new FakeServer(); server.commitThenFail = true; const s = make(server)
  s.set(D('a', '1')); await vi.advanceTimersByTimeAsync(700)
  expect(s.getSnapshot().status).toBe('offline')
  s.set(D('a', '0')); await vi.advanceTimersByTimeAsync(2000)
  expect(s.getSnapshot().status).toBe('saved')
  expect(server.draft.decisions).toEqual({ a: '0' })
})

test('un cambio hecho durante el envío también se guarda', async () => {
  const server = new FakeServer(); let open = () => {}
  server.gate = new Promise((r) => { open = r }); const s = make(server)
  s.set(D('a', '1')); await vi.advanceTimersByTimeAsync(700)
  expect(s.getSnapshot().status).toBe('saving')
  s.set(D('a', '0')); open(); await vi.advanceTimersByTimeAsync(1500)
  expect(server.draft.decisions).toEqual({ a: '0' })
  expect(s.getSnapshot().status).toBe('saved')
})

test('un rechazo del servidor no se repite solo; un tiempo agotado sí', async () => {
  const server = new FakeServer(); server.fail = new Error('denegado'); const s = make(server)
  s.set(D('a', '1')); await vi.advanceTimersByTimeAsync(60000)
  expect(s.getSnapshot()).toMatchObject({ status: 'error', error: 'denegado', pendingCount: 1 })
  server.fail = null
  expect(await s.flush()).toBe(true)
  server.gate = new Promise(() => {}); s.set(D('b', '1')); await vi.advanceTimersByTimeAsync(21000)
  expect(s.getSnapshot().status).toBe('offline')
})

test('borrar una decisión y volver al valor original', async () => {
  const server = new FakeServer(); server.draft = applyPatch(empty(), D('a', '1')); const s = make(server)
  s.set(D('a', null)); s.set(D('a', '1'))
  expect(s.getSnapshot()).toMatchObject({ status: 'saved', pendingCount: 0 })
  s.set(D('a', null)); await vi.advanceTimersByTimeAsync(700)
  expect(server.draft.decisions).toEqual({})
})

const broken = (when: 'always' | 'write'): ReturnType<typeof memory> => {
  const base = memory()
  const fail = () => { throw new DOMException('cuota', 'QuotaExceededError') }
  return when === 'always' ? { ...base, getItem: fail, setItem: fail, removeItem: fail } : { ...base, setItem: fail }
}

test.each(['always', 'write'] as const)('almacenamiento inutilizable (%s): lo dice y nunca anuncia protección', async (when) => {
  const server = new FakeServer(); server.fail = new Network('x'); const s = make(server, broken(when), false)
  expect(s.getSnapshot()).toMatchObject({ recoverable: false, status: 'saved' })
  s.set(D('a', '1'))
  expect(s.getSnapshot().status).toBe('unprotected')
  await vi.advanceTimersByTimeAsync(700)
  expect(s.getSnapshot()).toMatchObject({ status: 'unprotected', pendingCount: 1, draft: { decisions: { a: '1' } } })
  server.fail = null; await vi.advanceTimersByTimeAsync(5000)
  expect(s.getSnapshot()).toMatchObject({ status: 'saved', recoverable: false })
  expect(server.draft.decisions).toEqual({ a: '1' })
})

test('la cuota se agota a mitad: descarta la copia vieja y se recupera al liberarse', async () => {
  const server = new FakeServer(); server.fail = new Network('x'); const storage = memory(); let full = false
  const s = make(server, { ...storage, setItem: (k: string, v: string) => { if (full) throw new Error('llena'); storage.setItem(k, v) } })
  s.set(D('a', '1')); expect(storage.m.size).toBe(1)
  full = true; s.set(D('b', '1'))
  expect(s.getSnapshot().recoverable).toBe(false)
  expect(storage.m.size).toBe(0)
  full = false; s.set(D('c', '1'))
  expect(s.getSnapshot()).toMatchObject({ recoverable: true })
  expect(JSON.parse(storage.m.get('k')!)).toHaveLength(3)
})

test('respaldo manual: se restaura en la misma evaluación y no en otra', async () => {
  const server = new FakeServer(); server.fail = new Network('x'); const s = make(server, broken('always'))
  s.set(D('a', '1')); const file = s.backup()
  server.fail = null
  const again = make(server)
  expect(again.restore(file)).toBe(1)
  await vi.advanceTimersByTimeAsync(0)
  expect(server.draft.decisions).toEqual({ a: '1' })
  const other = new DraftStore({ initial: empty(), transport: server, storage: memory(), storageKey: 'otra' })
  expect(() => other.restore(file)).toThrow(/otra evaluación/)
  expect(() => other.restore('{}')).toThrow(/válido/)
})

test('un respaldo antiguo no pisa un valor más nuevo del servidor', async () => {
  const server = new FakeServer(); server.fail = new Network('x'); const s = make(server); s.set(D('a', '1')); const file = s.backup(); s.close()
  server.fail = null; server.draft = applyPatch(server.draft, D('a', '0'))
  const again = make(server); again.restore(file); await vi.advanceTimersByTimeAsync(0)
  expect(again.getSnapshot().status).toBe('conflict')
  expect(server.draft.decisions).toEqual({ a: '0' })
})

test('respuestas muy rápidas: cien cambios, pocas escrituras, ninguna pérdida', async () => {
  const server = new FakeServer(); const s = make(server)
  for (let i = 0; i < 100; i += 1) { s.set(D(`k${i}`, i % 2 ? '1' : '0')); await vi.advanceTimersByTimeAsync(50) }
  await vi.advanceTimersByTimeAsync(2000)
  expect(Object.keys(server.draft.decisions)).toHaveLength(100)
  expect(s.getSnapshot().status).toBe('saved')
  expect(server.writes.length).toBeLessThan(10)
})
