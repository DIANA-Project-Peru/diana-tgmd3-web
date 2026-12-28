import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { Sha256 } from '../../src/domain/sha256.ts'
import { buildInventory } from '../../src/media/inventory.ts'
import { checkNetlify } from '../../scripts/check-netlify.mjs'
import { readFirebaseEnv } from '../../src/firebase/config.ts'
import { initialSelection, pendingSkills, requiredSlots } from '../../src/domain/cases/selection.ts'
import { makeCsv } from './fixtures.ts'

const mp4 = (name: string) => new File(['v'], name)
const csv = (name: string, text: string) => new File([text], name)

test('SHA-256 incremental coincide con Node en límites de bloque', () => {
  for (const size of [0, 1, 55, 56, 63, 64, 65, 1000, 70000]) {
    const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31) & 255)
    const h = new Sha256()
    for (let i = 0; i < size; i += 777) h.update(bytes.subarray(i, i + 777))
    expect(h.digestHex()).toBe(createHash('sha256').update(bytes).digest('hex'))
  }
})

describe('inventario', () => {
  test('empareja por nombre y aísla las incidencias', async () => {
    const items = await buildInventory([
      mp4('A_1.mp4'), csv('A_1.csv', makeCsv('A_1')), mp4('A_2.MP4'), csv('A_3.csv', makeCsv('A_3')),
      mp4('A_4.mp4'), csv('A_4.csv', 'x,y\n1,2'), mp4('A_5.mp4'), mp4('A_5.mp4'), csv('A_5.csv', makeCsv('A_5')), new File([''], 'nota.txt'), mp4('._A_1.mp4'),
    ])
    expect(items.map((i) => [i.id, i.ready, i.issues[0]?.code])).toEqual([
      ['A_1', true, undefined], ['A_2', false, 'csv_missing'], ['A_3', false, 'video_missing'], ['A_4', false, 'contract_unknown'], ['A_5', false, 'duplicate_file'],
    ])
    expect(items[0].csvSha256).toMatch(/^[0-9a-f]{64}$/)
  })
  test('un cambio en el CSV cambia su huella', async () => {
    const [a] = await buildInventory([mp4('A.mp4'), csv('A.csv', makeCsv('A'))])
    const [b] = await buildInventory([mp4('A.mp4'), csv('A.csv', makeCsv('A').replace('"10"', '"10.1"'))])
    expect(a.csvSha256).not.toBe(b.csvSha256)
  })
})

test('guardas de entorno', () => {
  const real = { VITE_FIREBASE_API_KEY: 'k', VITE_FIREBASE_PROJECT_ID: 'proyecto', VITE_APP_ENV: 'production', MODE: 'production' }
  expect(readFirebaseEnv(real).useEmulators).toBe(false)
  expect(readFirebaseEnv({ ...real, VITE_APP_ENV: 'staging', DEV: true }).environment).toBe('staging')
  expect(() => readFirebaseEnv({ ...real, DEV: true })).toThrow(/desarrollo/)
  expect(() => readFirebaseEnv({ ...real, VITE_APP_ENV: '' })).toThrow(/VITE_APP_ENV/)
  expect(() => readFirebaseEnv({})).toThrow(/Falta/)
  expect(() => readFirebaseEnv({ ...real, VITE_USE_FIREBASE_EMULATORS: 'true' })).toThrow(/demo/)
  expect(() => readFirebaseEnv({ ...real, VITE_FIREBASE_PROJECT_ID: 'demo-x' })).toThrow(/demo/)
  expect(() => readFirebaseEnv({ ...real, MODE: 'emulator' })).toThrow(/emulator/)
  expect(() => readFirebaseEnv({ ...real, VITE_USE_FIREBASE_EMULATORS: 'si' })).toThrow()
})

// Solo en el equipo que tiene los datos: DIANA_DATA_DIR=/ruta npm test
const dir = process.env.DIANA_DATA_DIR
describe.skipIf(!dir || !existsSync(dir))('colección real (local)', () => {
  test('58 pares, 1.538 segmentos, 35 directos, 23 con extras en 30 habilidades, 1.508 finales', async () => {
    const files = readdirSync(dir!).map((n) => (n.endsWith('.csv') ? csv(n, readFileSync(join(dir!, n), 'utf8')) : mp4(n)))
    const items = await buildInventory(files)
    expect(items).toHaveLength(58)
    expect(items.every((i) => i.ready)).toBe(true)
    const segments = items.map((i) => i.segmentation!.segments)
    const pending = segments.map((s) => pendingSkills(initialSelection(s)).length)
    expect(segments.flat()).toHaveLength(1538)
    expect(pending.filter((n) => n === 0)).toHaveLength(35)
    expect(pending.filter((n) => n > 0)).toHaveLength(23)
    expect(pending.reduce((a, b) => a + b, 0)).toBe(30)
    // 26 intentos por participante una vez elegidas las parejas.
    expect(segments.length * 26).toBe(1508)
    for (const s of segments) if (pendingSkills(initialSelection(s)).length === 0) expect(requiredSlots(initialSelection(s))).toHaveLength(100)
    expect(new Set(items.flatMap((i) => i.issues.map((x) => x.code)))).toEqual(new Set(['attempts_extra']))
  })
})

test('Netlify: las vistas previas nunca compilan contra producción', () => {
  const env = { VITE_FIREBASE_API_KEY: 'k', VITE_FIREBASE_PROJECT_ID: 'p', VITE_APP_ENV: 'production' }
  expect(() => checkNetlify({ NETLIFY: 'true', CONTEXT: 'production', ...env })).not.toThrow()
  expect(() => checkNetlify({ NETLIFY: 'true', CONTEXT: 'deploy-preview', ...env })).toThrow(/producción/)
  expect(() => checkNetlify({ NETLIFY: 'true', CONTEXT: 'branch-deploy', ...env, VITE_APP_ENV: 'staging' })).not.toThrow()
  expect(() => checkNetlify({ NETLIFY: 'true', CONTEXT: 'production' })).toThrow(/VITE_FIREBASE_API_KEY/)
  expect(() => checkNetlify({})).not.toThrow()
})
