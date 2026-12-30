// Reglas de la cuarta iteración: rondas, lotes, diseño de revisión, materiales,
// colecciones del servidor, entregas, liberación de espacio y revisión individual.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, it } from 'vitest'
import { assertFails as deny, assertSucceeds as allow, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, query, where, writeBatch, Timestamp, type DocumentData, type QueryConstraint } from 'firebase/firestore'
import type { AuditType } from '../../src/domain/model.ts'
import { materialIdFor } from '../../src/domain/distribution/types.ts'
import { roles, now, profile, campaign, specimen, assignment, evaluation, cid, cp, ap, eid, ep, rp, roster, slots, decisions } from './fixtures.ts'

let env: RulesTestEnvironment
beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8280').split(':')
  env = await initializeTestEnvironment({ projectId: 'demo-diana-rules', firestore: { host, port: Number(port), rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(async () => { await env?.cleanup() })

const clients = new Map<string, ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['firestore']>>()
const db = (uid: string) => {
  if (!clients.has(uid)) clients.set(uid, (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore())
  return clients.get(uid)!
}
const read = (uid: string, path: string) => getDoc(doc(db(uid), path))
const list = (uid: string, table: string, ...filters: QueryConstraint[]) => getDocs(query(collection(db(uid), table), ...filters))
type Write = [path: string, data: DocumentData, update?: boolean]
const patch = (path: string, data: DocumentData): Write => [path, { updated_at: now, ...data }, true]
async function commit(uid: string, ...writes: Write[]) {
  const batch = writeBatch(db(uid))
  for (const [path, data, update] of writes) {
    if (update) batch.update(doc(db(uid), path), data)
    else batch.set(doc(db(uid), path), data)
  }
  return batch.commit()
}
async function seed(...writes: Write[]) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const batch = writeBatch(ctx.firestore())
    for (const [path, data] of writes) batch.set(doc(ctx.firestore(), path), data)
    await batch.commit()
  })
}
let serial = 0
function audited(uid: string, type: AuditType, write: Write): Write[] {
  const ref = 'ev' + ++serial
  return [[write[0], { ...write[1], audit_ref: ref }, write[2]],
    ['audit_events/' + ref, { type, target: write[0], campaign_id: 'C005', actor_uid: uid, actor_role: roles[uid], at: now, detail: '' }]]
}
const old = Timestamp.fromMillis(1000)
const project = 'campaigns/C005'
beforeEach(async () => {
  await env.clearFirestore()
  await seed(...Object.keys(roles).map((u): Write => ['users/' + u, profile(u)]), [project, campaign])
})

const lot = (data: DocumentData = {}) => ({ lot_id: 'L01', campaign_id: 'C005', name: 'Piloto', status: 'open', video_ids: ['clip'], created_by: 'lead', created_at: now, updated_at: now, ...data })
const lp = 'lots/C005__L01'

it('rounds hang from a primary study, one level deep', async () => {
  const round = { ...campaign, campaign_id: 'C005-P', round_of: 'C005', round_kind: 'pilot', round_label: 'Piloto' }
  await deny(commit('alice', ['campaigns/C005-P', { ...round, created_by: 'alice' }]))
  for (const bad of [{ round_kind: 'other' }, { round_label: '' }, { round_of: 'missing' }, { round_of: 'C005-P' }, { extra: 1 }]) {
    await deny(commit('lead', ['campaigns/C005-P', { ...round, ...bad }]))
  }
  await allow(commit('lead', ['campaigns/C005-P', round]))
  await deny(commit('lead', ['campaigns/C005-Q', { ...round, campaign_id: 'C005-Q', round_of: 'C005-P' }]))
  await allow(commit('lead', patch('campaigns/C005-P', { round_label: 'Piloto 2' })))
  for (const change of [{ round_of: null }, { round_kind: 'definitive' }]) await deny(commit('lead', patch('campaigns/C005-P', change)))
})

it('lots: management creates and edits, review reads, evaluators never see them', async () => {
  await deny(commit('alice', [lp, { ...lot(), created_by: 'alice' }]))
  await deny(commit('judge', [lp, { ...lot(), created_by: 'judge' }]))
  for (const bad of [{ lot_id: 'L02' }, { lot_id: 'bad__x' }, { campaign_id: 'C999' }, { status: 'closed' }, { name: '' },
    { video_ids: Array.from({ length: 1001 }, (_, i) => 'v' + i) }, { extra: 1 }, { created_at: old }]) {
    await deny(commit('lead', [lp, lot(bad)]))
  }
  await allow(commit('lead', [lp, lot()]))
  await allow(read('judge', lp))
  await deny(read('alice', lp))
  await allow(commit('lead', patch(lp, { name: 'Lote 1', status: 'closed', video_ids: ['clip', 'other'] })))
  await allow(commit('lead', patch(lp, { status: 'archived' })))
  for (const change of [{ status: 'gone' }, { campaign_id: 'X' }, { created_by: 'admin' }]) await deny(commit('lead', patch(lp, change)))
})

it('assignments may name an open lot of the same round; old ones need none', async () => {
  await seed([cp, specimen()], [rp, roster()])
  const add = (data: DocumentData = {}) => commit('lead', [ap(), { ...assignment(), ...data }], patch(rp, { changed: 'alice', 'raters.alice': 1 }))
  await deny(add({ lot_id: 'L01' }))
  await seed(['lots/C005__L02', lot({ lot_id: 'L02', status: 'closed' })], ['lots/OTHER__L03', lot({ lot_id: 'L03', campaign_id: 'OTHER' })])
  await deny(add({ lot_id: 'L02' }))
  await deny(add({ lot_id: 'L03' }))
  await seed([lp, lot()])
  await deny(add({ lot_id: 'L01', video_size: 1 }))
  await allow(add({ lot_id: 'L01', video_size: specimen().video_size }))
})

it('rosters carry the planned design: 1 individual, 2 or 3 concordance', async () => {
  await deny(commit('lead', [cp, specimen()], [rp, { ...roster(), planned: 4 }]))
  await deny(commit('lead', [cp, specimen()], [rp, { ...roster(), planned: 0 }]))
  await allow(commit('lead', [cp, specimen()], [rp, { ...roster(), planned: 1 }]))
  await deny(commit('lead', patch(rp, { planned: 1 })))
  await deny(commit('alice', patch(rp, { planned: 2 })))
  await deny(commit('judge', patch(rp, { planned: 2 })))
  await allow(commit('lead', patch(rp, { planned: 2 })))
  await deny(commit('lead', patch(rp, { planned: 5 })))
  await allow(commit('lead', [ap(), assignment()], patch(rp, { changed: 'alice', 'raters.alice': 1, planned: 1 })))
})

const vsha = 'a'.repeat(64)
const csha = 'b'.repeat(64)
const mid = materialIdFor('clip', vsha, csha)
const material = (data: DocumentData = {}) => ({
  material_id: mid, video_id: 'clip', status: 'current', superseded_by: null, video_sha256: vsha, csv_sha256: csha,
  video_size: 20000, csv_size: 400, drive_video_id: 'F1', drive_csv_id: 'F2', segments: 26, segmentation_revision: 's1', pending_skills: 0,
  validation: 'valid', issues: [], sync_state: 'synced', sync_error: '', checked_at: '2026-12-30T10:00:00Z',
  created_by: 'lead', created_at: now, updated_at: now, ...data,
})

const segmentation = (data: DocumentData = {}): Write => ['material_segmentations/' + mid, { material_id: mid, video_id: 'clip',
  segmentation: { contract: 'diana-seg.1', source_id: 'clip', revision: 's1', video_sha256: vsha, fps: 30, segments: specimen().segments },
  created_by: 'lead', created_at: now, updated_at: now, ...data }]

it('materials: id derived from hashes, immutable content, management only', async () => {
  const mp = 'materials/' + mid
  await deny(commit('alice', [mp, { ...material(), created_by: 'alice' }], segmentation({ created_by: 'alice' })))
  await deny(commit('judge', [mp, { ...material(), created_by: 'judge' }], segmentation({ created_by: 'judge' })))
  for (const bad of [{ material_id: 'x' }, { video_sha256: 'c'.repeat(64) }, { csv_sha256: 'A'.repeat(64) }, { video_size: 0 },
    { status: 'superseded' }, { validation: 'maybe' }, { sync_state: 'x' }, { pending_skills: 14 }, { segments: -1 }, { extra: 1 }]) {
    await deny(commit('lead', [mp, material(bad)], segmentation()))
  }
  await deny(commit('lead', [mp, material()]))
  await deny(commit('lead', [mp, material()], segmentation({ video_id: 'other' })))
  await deny(commit('lead', [mp, material()], segmentation({ segmentation: { source_id: 'other', segments: [] } })))
  await deny(commit('lead', ['materials/other', material()], segmentation()))
  await allow(commit('lead', [mp, material()], segmentation()))
  await allow(read('judge', 'material_segmentations/' + mid))
  await deny(read('alice', 'material_segmentations/' + mid))
  await deny(commit('lead', patch('material_segmentations/' + mid, { video_id: 'x' })))
  await allow(read('judge', mp))
  await deny(read('alice', mp))
  await allow(commit('lead', patch(mp, { drive_video_id: 'F9', sync_state: 'error', sync_error: 'cuota', checked_at: 'x' })))
  await allow(commit('lead', patch(mp, { status: 'superseded', superseded_by: 'clip__z' })))
  for (const change of [{ video_sha256: 'c'.repeat(64) }, { segments: 3 }, { video_size: 1 }, { created_by: 'admin' }]) {
    await deny(commit('lead', patch(mp, change)))
  }
})

it('drive links, grants and access jobs are written only by the server', async () => {
  await seed(['drive_links/alice', { uid: 'alice', google_email: 'a@g.test' }], ['drive_links/bob', { uid: 'bob' }],
    ['drive_grants/alice__F1', { uid: 'alice', file_id: 'F1' }], ['drive_grants/bob__F1', { uid: 'bob', file_id: 'F1' }], ['access_jobs/j1', { state: 'done' }])
  for (const uid of ['lead', 'alice', 'judge']) {
    for (const path of ['drive_links/' + uid, 'drive_grants/x__F1', 'access_jobs/j2']) await deny(commit(uid, [path, { uid }]))
  }
  await allow(read('alice', 'drive_links/alice'))
  await deny(read('alice', 'drive_links/bob'))
  await allow(read('lead', 'drive_links/bob'))
  await allow(list('alice', 'drive_grants', where('uid', '==', 'alice')))
  await deny(list('alice', 'drive_grants'))
  await deny(read('alice', 'drive_grants/bob__F1'))
  await allow(read('lead', 'access_jobs/j1'))
  await deny(read('judge', 'access_jobs/j1'))
  await deny(read('off', 'drive_links/off'))
})

const token = 'Zx8rT2b7Qk1mN4pW0sV5yA'
const delivery = (data: DocumentData = {}) => ({ delivery_id: token, rater_uid: 'alice', rater_code: 'ALICE', campaign_id: 'C005', lot_id: null, lot_name: '', status: 'active', created_by: 'lead', created_at: now, updated_at: now, ...data })

it('delivery links: only the recipient reads them, and the id grants nothing', async () => {
  const dp = 'deliveries/' + token
  await deny(commit('alice', [dp, { ...delivery(), created_by: 'alice' }]))
  for (const bad of [{ rater_uid: 'judge', rater_code: 'JUDGE' }, { rater_code: 'BOB' }, { campaign_id: 'C999' }, { lot_id: 'L01' }, { status: 'revoked' }, { extra: 1 }]) {
    await deny(commit('lead', [dp, delivery(bad)]))
  }
  await deny(commit('lead', ['deliveries/short', { ...delivery(), delivery_id: 'short' }]))
  await seed([lp, lot()])
  await allow(commit('lead', [dp, delivery({ lot_id: 'L01', lot_name: 'Piloto' })]))
  await allow(read('alice', dp))
  await deny(read('bob', dp))
  await deny(read('judge', dp))
  await allow(list('alice', 'deliveries', where('rater_uid', '==', 'alice'), where('status', '==', 'active')))
  await deny(list('bob', 'deliveries', where('status', '==', 'active')))
  await deny(commit('alice', patch(dp, { status: 'revoked' })))
  await allow(commit('lead', patch(dp, { status: 'revoked' })))
  await deny(commit('lead', patch(dp, { status: 'active' })))
})

const release = (data: DocumentData = {}) => ({
  release_id: 'rel00001', campaign_id: 'C005', lot_id: 'L01', rater_uid: 'alice', rater_code: 'ALICE', video_ids: ['clip'],
  video_sha256: { clip: vsha }, csv_sha256: { clip: csha }, bytes: 20400, status: 'authorized', note: '', created_by: 'lead',
  created_at: now, updated_at: now, audit_ref: null, ...data,
})

it('releases are audited authorizations; local reports stay within them', async () => {
  const rel = 'releases/rel00001'
  await deny(commit('lead', [rel, release()]))
  await deny(commit('alice', ...audited('alice', 'release_authorized', [rel, { ...release(), created_by: 'alice' }])))
  for (const bad of [{ video_sha256: {} }, { rater_code: 'BOB' }, { video_ids: [] }, { bytes: -1 }, { status: 'revoked' }]) {
    await deny(commit('lead', ...audited('lead', 'release_authorized', [rel, release(bad)])))
  }
  await allow(commit('lead', ...audited('lead', 'release_authorized', [rel, release()])))
  await allow(read('alice', rel))
  await deny(read('bob', rel))
  const report = (uid: string, video: string, data: DocumentData = {}): Write => ['local_reports/' + uid + '__' + video,
    { report_id: uid + '__' + video, uid, video_id: video, release_id: 'rel00001', state: 'deleted_verified', at: now, ...data }]
  await deny(commit('alice', report('alice', 'other')))
  await deny(commit('bob', report('bob', 'clip')))
  await deny(commit('alice', report('alice', 'clip', { state: 'kept' })))
  await deny(commit('alice', report('alice', 'clip', { at: old })))
  await allow(commit('alice', report('alice', 'clip')))
  await allow(commit('alice', report('alice', 'clip', { state: 'deleted_manual' })))
  await allow(read('lead', 'local_reports/alice__clip'))
  await deny(read('bob', 'local_reports/alice__clip'))
  await deny(commit('lead', patch(rel, { status: 'revoked' })))
  await allow(commit('lead', ...audited('lead', 'release_revoked', patch(rel, { status: 'revoked' }))))
  await deny(commit('alice', report('alice', 'clip')))
})

const rid = eid() + '__rev'
const rvp = 'reviews/' + rid
const review = (data: DocumentData = {}) => ({
  review_id: rid, case_id: cid, campaign_id: 'C005', video_id: 'clip', evaluation_id: eid(), reviewer_uid: 'judge', reviewer_code: 'JUDGE',
  catalog_version: specimen().catalog_version, scoring_version: '1', outcome: null, comments: '', revised_decisions: {}, justifications: {},
  material: null, application_version: '2', status: 'draft', seq: 0, created_at: now, updated_at: now, audit_ref: null, ...data,
})
async function single(planned = 1) {
  await seed([cp, { ...specimen(), started: true }], [rp, { ...roster('alice'), planned }],
    [ap(), { ...assignment(), status: 'submitted', decided: 100 }],
    [ep(), { ...evaluation(), status: 'submitted', submitted_at: now, seq: 2, decisions }])
}
const verified = { state: 'verified', video_sha256: vsha, csv_sha256: csha }
const close = (data: DocumentData) => audited('judge', 'review_final', patch(rvp, { status: 'final', finalized_at: now, seq: 2, ...data }))

it('individual review: one planned evaluation, an independent reviewer and an intact original', async () => {
  await single(2)
  await deny(commit('judge', [rvp, review()]))
  await single(1)
  await deny(commit('alice', [rvp, { ...review(), reviewer_uid: 'alice', reviewer_code: 'ALICE' }]))
  await deny(commit('lead', [rvp, { ...review(), reviewer_uid: 'lead', reviewer_code: 'LEAD' }]))
  for (const bad of [{ review_id: 'x' }, { reviewer_code: 'SECOND' }, { outcome: 'approved' }, { status: 'final' }, { seq: 1 },
    { revised_decisions: { bad: '1' } }, { video_id: 'other' }, { evaluation_id: eid('alice', 2) }, { extra: 1 }]) {
    await deny(commit('judge', [rvp, review(bad)]))
  }
  await allow(commit('judge', [rvp, review()]))
  await allow(read('lead', rvp))
  await deny(read('alice', rvp))
  await allow(commit('judge', patch(rvp, { seq: 1, outcome: 'revised', comments: 'Ver la carrera', revised_decisions: { [slots[0]]: '0' }, justifications: { [slots[0]]: 'Talón' } })))
  await deny(commit('second', patch(rvp, { seq: 2, comments: 'otra persona' })))
  // Revisada sin material verificado, o sin justificar un cambio: no se cierra.
  await deny(commit('judge', ...close({})))
  await deny(commit('judge', ...close({ material: verified, justifications: {} })))
  await allow(commit('judge', ...close({ material: verified })))
  await deny(commit('judge', patch(rvp, { seq: 3, comments: 'después' })))
  let original: DocumentData | undefined
  await env.withSecurityRulesDisabled(async (ctx) => { original = (await getDoc(doc(ctx.firestore(), ep()))).data() })
  if (JSON.stringify(original?.decisions) !== JSON.stringify(decisions)) throw new Error('La evaluación original cambió')
})

it('individual review: corrections need a comment, and a reopened evaluation is no longer reviewable', async () => {
  await single(1)
  // Un revisor que también evaluó el caso no puede revisarlo.
  await seed(['assignments/' + cid + '__second', { ...assignment('second'), rater_uid: 'second' }])
  await deny(commit('second', [rvp, { ...review(), reviewer_uid: 'second', reviewer_code: 'SECOND' }]))
  await allow(commit('judge', [rvp, review()]))
  await deny(commit('judge', ...close({ seq: 1, outcome: 'changes_requested', comments: '  ' })))
  await allow(commit('judge', ...close({ seq: 1, outcome: 'approved' })))
  await seed([rvp, review({ seq: 0 })], [rp, { ...roster('alice'), raters: { alice: 2 }, planned: 1 }])
  await deny(commit('judge', patch(rvp, { seq: 1, comments: 'x' })))
})
