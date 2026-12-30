import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import {
  assertFails as deny, assertSucceeds as allow, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collection, doc, getDoc, getDocs, query, where, writeBatch, deleteDoc, deleteField,
  Timestamp, type DocumentData, type QueryConstraint,
} from 'firebase/firestore'
import { adjudicationIdFor, type AuditType } from '../../src/domain/model.ts'
import { ALLOWED_DECISIONS } from '../../src/domain/tgmd3/types.ts'
import {
  roles, now, profile, campaign, specimen, assignment, evaluation, adjudication,
  cid, cp, ap, eid, ep, jp, roster, rp, slots, decisions,
} from './fixtures.ts'

let env: RulesTestEnvironment
beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8280').split(':')
  env = await initializeTestEnvironment({
    projectId: 'demo-diana-rules', firestore: { host, port: Number(port), rules: readFileSync('firestore.rules', 'utf8') },
  })
})
afterAll(async () => { await env?.cleanup() })

const connect = (uid: string) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore()
const clients = new Map<string, ReturnType<typeof connect>>()
function db(uid: string) {
  const cached = clients.get(uid)
  if (cached) return cached
  const store = connect(uid)
  clients.set(uid, store)
  return store
}
const read = (uid: string, path: string) => getDoc(doc(db(uid), path))
const list = (uid: string, table: string, ...filters: QueryConstraint[]) =>
  getDocs(query(collection(db(uid), table), ...filters))

type Write = [path: string, data: DocumentData, update?: boolean]
const patch = (path: string, data: DocumentData): Write => [path, { updated_at: now, ...data }, true]
async function commit(uid: string, ...writes: Write[]) {
  const store = db(uid)
  const batch = writeBatch(store)
  for (const [path, data, update] of writes) {
    if (update) batch.update(doc(store, path), data)
    else batch.set(doc(store, path), data)
  }
  return batch.commit()
}
async function seed(...writes: Write[]) {
  await env.withSecurityRulesDisabled(async ctx => {
    const store = ctx.firestore()
    const batch = writeBatch(store)
    for (const [path, data] of writes) batch.set(doc(store, path), data)
    await batch.commit()
  })
}
const project = 'campaigns/C005'
const old = Timestamp.fromMillis(1000)
let serial = 0
function event(uid: string, type: AuditType, target: string) {
  return {
    type, target, campaign_id: target.startsWith('users/') ? null : 'C005',
    actor_uid: uid, actor_role: roles[uid], at: now, detail: ''
  }
}
function audited(uid: string, type: AuditType, write: Write, override: DocumentData = {}): Write[] {
  const ref = 'event' + (++serial)
  return [[write[0], { ...write[1], audit_ref: ref }, write[2]],
  ['audit_events/' + ref, { ...event(uid, type, write[0]), ...override }]]
}
async function reset() {
  await env.clearFirestore()
  await seed(...Object.keys(roles).map((u): Write => ['users/' + u, profile(u)]))
}
beforeEach(reset)

const initialRoster = (case_id = cid): Write => ['rosters/' + case_id, { ...roster(), case_id }]
const change = (changed = 'alice', revision = 1) =>
  patch(rp, { changed, ['raters.' + changed]: revision || deleteField() })
const verified = { state: 'verified', video_sha256: specimen().video_sha256, csv_sha256: specimen().csv_sha256 }
async function setup(...raters: string[]) {
  await seed([project, campaign], [cp, specimen()], [rp, roster(...raters)], ...raters.map((u): Write => [ap(u), assignment(u)]))
}
function start(uid = 'alice', revision = 1, first = true, overrides: DocumentData = {}): Write[] {
  const writes: Write[] = [[ep(uid, revision), { ...evaluation(uid, revision), ...overrides }],
  patch(ap(uid), { status: 'in_progress' })]
  if (first) writes.push(patch(cp, { started: true }))
  return writes
}
const save = (seq = 1) => patch(ep(), { seq, decisions, evidence: { [slots[0]]: 1.2 }, notes: { run: 'OK' } })
function submit(uid = 'alice', seq = 2, rev = 1, audit: DocumentData = {}): Write[] {
  return [...audited(uid, 'evaluation_submitted', patch(ep(uid, rev), { status: 'submitted', submitted_at: now, seq }), audit),
  patch(ap(uid), { status: 'submitted', decided: 100 })]
}
function reopen(revision = 2, reopen_reason = 'Check evidence', uid = 'alice') {
  return [...audited('lead', 'assignment_reopened', patch(ap(uid), { status: 'reopened', revision, reopen_reason, decided: 0 })), change(uid, revision)]
}
const withdraw = (uid = 'alice') => [...audited('lead', 'assignment_withdrawn', patch(ap(uid), { status: 'withdrawn' })), change(uid, 0)]
function replace() {
  const next = specimen(2)
  return [...audited('lead', 'case_superseded', patch(cp, { status: 'superseded', superseded_by: next.case_id })),
  ['cases/' + next.case_id, next] as Write, initialRoster(next.case_id)]
}
async function submitted(...raters: string[]) {
  await setup(...raters)
  await seed([cp, { ...specimen(), started: true }], ...raters.flatMap((u): Write[] => [
    [ap(u), { ...assignment(u), status: 'submitted', decided: 100 }],
    [ep(u), { ...evaluation(u), status: 'submitted', submitted_at: now, seq: 2, decisions }],
  ]))
}
const finish = (seq = 2) => audited('judge', 'adjudication_final', patch(jp, { status: 'final', material: verified, finalized_at: now, seq }))

it('creates and updates profiles only through audited admin writes', async () => {
  const create: Write = ['users/new', profile('new', 'rater')]
  const add = (data = {}) => audited('admin', 'user_created', [create[0], { ...create[1], ...data }])
  await deny(commit('judge', ...audited('judge', 'user_created', [create[0], { ...create[1], created_by: 'judge' }])))
  await deny(commit('admin', create))
  for (const bad of [{ uid: 'bob' }, { code: 'a' }, { code: 'bad!' }, { code: 'x'.repeat(21) },
  { role: ['admin', 'rater'] }, { role: 'owner' }, { status: 'unknown' }, { extra: true }, { created_at: old }]) {
    await deny(commit('admin', ...add(bad)))
  }
  await allow(commit('admin', ...add()))
  const edit = (data: DocumentData) => audited('admin', 'user_updated', patch(create[0], data))
  await deny(commit('admin', patch(create[0], { role: 'supervisor' })))
  for (const bad of [{ email: 'other' }, { role: 'bad' }, { role: 'supervisor' }, { code: deleteField() }, { status: 'gone' }, { updated_at: old }]) {
    await deny(commit('admin', ...edit(bad)))
  }
  await allow(commit('admin', ...edit({ role: 'adjudicator', status: 'disabled', code: 'B_2', display_name: 'New' })))
  await allow(commit('admin', ...audited('admin', 'user_updated', patch('users/admin', { display_name: 'A' }))))
  for (const change of [{ role: 'rater' }, { status: 'disabled' }]) {
    await deny(commit('admin', ...audited('admin', 'user_updated', patch('users/admin', change))))
  }
  await deny(commit('alice', ...audited('alice', 'user_updated', patch('users/alice', { role: 'admin' }))))
})

it('blocks anonymous, unregistered and disabled accounts, except self profile reads', async () => {
  await submitted('alice', 'bob')
  await seed([jp, adjudication], ['audit_events/one', event('admin', 'user_created', 'users/alice')])
  await seed(['users/legacy', { ...profile('legacy', 'rater'), role: 'supervisor' }])
  await deny(read('legacy', project))
  await deny(commit('legacy', patch(project, { name: 'legacy' })))
  await allow(commit('admin', ...audited('admin', 'user_updated', patch('users/legacy', { role: 'rater' }))))
  await allow(read('off', 'users/off'))
  await allow(read('alice', 'users/alice'))
  await allow(read('lead', 'users/alice'))
  await deny(read('bob', 'users/alice'))
  for (const uid of ['', 'stranger', 'off']) {
    for (const path of ['users/alice', project, cp, rp, ap(), ep(), jp, 'audit_events/one']) await deny(read(uid, path))
    await deny(commit(uid, patch(project, { name: 'forged' })))
    await deny(commit(uid, ['audit_events/bad', { ...event('admin', 'user_updated', 'users/admin'), actor_uid: uid }]))
  }
  await deny(commit('stranger', ['users/stranger', profile('stranger', 'admin')]))
  await allow(commit('admin', ...audited('admin', 'user_updated', patch('users/alice', { status: 'disabled' }))))
  await allow(read('alice', 'users/alice'))
  for (const path of [cp, ap(), ep()]) await deny(read('alice', path))
})

it('limits campaign creation and editable fields to management', async () => {
  for (const id of ['_bad', 'bad__id', 'bad!', 'a'.repeat(41)]) {
    await deny(commit('lead', ['campaigns/' + id, { ...campaign, campaign_id: id }]))
  }
  for (const bad of [{ campaign_id: 'other' }, { created_by: 'admin' }, { status: 'closed' }, { extra: 1 }, { updated_at: old }]) {
    await deny(commit('lead', [project, { ...campaign, ...bad }]))
  }
  await deny(commit('judge', [project, { ...campaign, created_by: 'judge' }]))
  await allow(commit('lead', [project, campaign]))
  await deny(read('alice', project))
  await deny(list('alice', 'campaigns'))
  for (const uid of ['admin', 'lead', 'judge']) await allow(read(uid, project))
  await deny(commit('alice', patch(project, { name: 'x' })))
  for (const change of [{ catalog_version: '2' }, { status: 'bad' }, { selection_mode: 'auto' }, { updated_at: old }]) {
    await deny(commit('admin', patch(project, change)))
  }
  await allow(commit('admin', patch(project, { name: 'New', project: 'P', selection_mode: 'supervisor', status: 'closed' })))
  await deny(commit('lead', [cp, specimen()], initialRoster()))
})

it('checks case identity, hashes, catalog, slots, initial state and active campaign', async () => {
  expect(slots).toHaveLength(100)
  await deny(commit('lead', [cp, specimen()], initialRoster()))
  await seed([project, campaign])
  for (const bad of [{ video_sha256: 'a'.repeat(63) }, { csv_sha256: 'g'.repeat(64) }, { started: true },
  { status: 'superseded' }, { superseded_by: 'x' }, { version: 0 }, { case_id: 'x' }, { catalog_version: 'wrong' },
  { selection: {} }, { required_slots: ['run__c9__t1'] }, { required_slots: [...slots, slots[0]] },
  { required_slots: [slots[0], slots[0]] }, { extra: 1 }, { created_at: old }]) {
    await deny(commit('lead', [cp, { ...specimen(), ...bad }], initialRoster()))
  }
  for (const video_id of ['bad__clip', '!clip']) {
    const case_id = 'C005__' + video_id + '__v1'
    await deny(commit('lead', ['cases/' + case_id, { ...specimen(), video_id, case_id }], initialRoster(case_id)))
  }
  await deny(commit('alice', [cp, { ...specimen(), created_by: 'alice' }], initialRoster()))
  await allow(commit('lead', [cp, specimen()], [rp, roster('alice')], [ap(), assignment()]))
})

it('checks assignment recipients, case material, counters and identity', async () => {
  await setup()
  await deny(commit('lead', [ap('bob'), assignment()], change()))
  for (const bad of [{ rater_code: 'XX' }, { campaign_id: 'x' }, { video_id: 'x' }, { video_sha256: 'c'.repeat(64) },
  { csv_sha256: 'x' }, { revision: 2 }, { decided: 1 }, { status: 'submitted' }, { required: 99 }, { extra: 1 }]) {
    await deny(commit('lead', [ap(), { ...assignment(), ...bad }], change()))
  }
  await seed(['users/bob', { ...profile('bob'), status: 'disabled' }])
  for (const uid of ['bob', 'judge', 'absent']) await deny(commit('lead', [ap(uid), assignment(uid)], change(uid)))
  await deny(commit('alice', [ap(), { ...assignment(), created_by: 'alice' }], change()))
  await allow(commit('lead', [ap(), assignment()], change()))
  await allow(commit('lead', ...replace()))
  await deny(commit('lead', [ap('carol'), assignment('carol')], change('carol')))
})

it('requires nullable keys even when their initial value is null', async () => {
  await seed([project, campaign])
  const incomplete = { ...specimen() } as DocumentData
  delete incomplete.selection_delegate
  await deny(commit('lead', [cp, incomplete], initialRoster()))
  await seed([cp, specimen()], initialRoster())
  const recipient = { ...assignment() } as DocumentData
  delete recipient.audit_ref
  await deny(commit('lead', [ap(), recipient], change()))
  await seed([ap(), assignment()], [rp, roster('alice')])
  const writes = start()
  delete writes[0][1].audit_ref
  await deny(commit('alice', ...writes))
  await submitted('alice', 'bob')
  const draft = { ...adjudication } as DocumentData
  delete draft.audit_ref
  await deny(commit('judge', [jp, draft]))
})

it('supports blinded queries, oversight filters and adjudicator conflicts', async () => {
  await submitted('alice', 'bob')
  await seed([jp, adjudication], [ep('carol'), evaluation('carol')], [ap('carol'), { ...assignment('carol'), status: 'in_progress' }])
  const own = where('rater_uid', '==', 'alice')
  const inCampaign = where('campaign_id', '==', 'C005')
  const inCase = where('case_id', '==', cid)
  const sent = where('status', '==', 'submitted')
  await allow(read('alice', cp))
  for (const table of ['assignments', 'evaluations']) {
    await allow(read('alice', table === 'assignments' ? ap() : ep()))
    await deny(read('alice', table === 'assignments' ? ap('bob') : ep('bob')))
    expect((await allow(list('alice', table, own))).size).toBe(1)
    await deny(list('alice', table))
    await deny(list('alice', table, where('rater_uid', '==', 'bob')))
  }
  await deny(list('alice', 'evaluations', inCase, sent))
  await deny(list('alice', 'cases', inCampaign))
  await deny(read('alice', jp))
  await deny(list('alice', 'adjudications', inCampaign))
  for (const uid of ['lead', 'admin', 'judge']) {
    for (const table of ['cases', 'assignments', 'adjudications']) await allow(list(uid, table, inCampaign))
    await deny(read(uid, ep('carol')))
    await deny(list(uid, 'evaluations', inCase))
    await allow(read(uid, ep()))
  }
  await allow(read('carol', ep('carol')))
  expect((await allow(list('lead', 'evaluations', inCampaign, sent))).size).toBe(2)
  expect((await allow(list('judge', 'evaluations', inCase, sent))).size).toBe(2)
  await deny(list('judge', 'evaluations', inCampaign, sent))
  await seed([ap('judge'), assignment('judge')])
  await deny(read('judge', ep()))
  await deny(list('judge', 'evaluations', inCase, sent))
})

it('only resolves absent evaluations for the assigned owner and current revision', async () => {
  await setup('alice')
  expect((await allow(read('alice', ep()))).exists()).toBe(false)
  await deny(read('bob', cp))
  await deny(read('bob', ep()))
  await deny(read('bob', ep('bob')))
  await deny(read('alice', ep('alice', 2)))
  await deny(read('alice', ep() + 'junk'))
  await seed([ap('other__bob'), assignment('other__bob')])
  await deny(read('bob', cp + '__other'))
})

function confirm(uid: string, data: DocumentData = {}) {
  return audited(uid, 'selection_confirmed', patch(cp, {
    selection: specimen().selection, selection_source: uid === 'lead' ? 'supervisor' : 'rater',
    selection_state: 'confirmed', selected_by: uid, required_slots: slots, ...data,
  }))
}

it('requires delegated or management confirmation and binds required counts to the case after the batch', async () => {
  await setup('alice', 'bob')
  await seed([cp, { ...specimen(), selection_state: 'pending', selection_source: null, required_slots: [] }],
    [ap(), { ...assignment(), required: 0 }], [ap('bob'), { ...assignment('bob'), required: 0 }])
  await deny(commit('alice', ...start()))
  await deny(commit('alice', patch(cp, { selection_delegate: 'bob' })))
  await allow(commit('lead', patch(cp, { selection_delegate: 'bob' })))
  await deny(commit('alice', ...confirm('alice')))
  await allow(commit('lead', patch(cp, { selection_delegate: 'alice' })))
  await deny(commit('alice', confirm('alice')[0]))
  for (const bad of [{ selection_source: 'supervisor' }, { selected_by: 'bob' }, { selection_state: 'pending' },
  { video_sha256: 'f'.repeat(64) }, { required_slots: ['invalid'] }]) {
    await deny(commit('alice', ...confirm('alice', bad)))
  }
  const adjust = patch(ap(), { required: 100 })
  await deny(commit('lead', adjust))
  await deny(commit('alice', ...confirm('alice'), patch(ap('bob'), { required: 100 })))
  await deny(commit('alice', ...confirm('alice'), patch(ap(), { required: 99 })))
  await allow(commit('alice', ...confirm('alice'), adjust))
  await deny(commit('bob', patch(ap('bob'), { required: 100 })))
  await deny(commit('lead', ...confirm('lead', { selection_source: 'rater' })))
  await allow(commit('lead', ...confirm('lead'), patch(ap('bob'), { required: 100 })))
})

it('atomically starts a matching draft and freezes the case for all raters', async () => {
  await setup('alice', 'bob')
  const [draft, progress, freeze] = start()
  for (const writes of [[draft], [progress], [freeze], [draft, progress], [draft, freeze], [progress, freeze]]) {
    await deny(commit('alice', ...writes))
  }
  await deny(commit('bob', ...start()))
  await deny(commit('alice', [ep('bob'), draft[1]], progress, freeze))
  await deny(commit('alice', draft, progress, [cp, { started: true }, true]))
  await deny(commit('alice', draft, patch(ap(), { status: 'in_progress', decided: 42 }), freeze))
  for (const bad of [{ rater_uid: 'bob' }, { rater_code: 'BOB' }, { evaluation_id: 'x' }, { campaign_id: 'x' },
  { video_id: 'x' }, { csv_sha256: 'd'.repeat(64) }, { video_sha256: 'a' }, { catalog_version: 'x' },
  { segmentation_revision: 'x' }, { revision: 2 }, { decisions }, { evidence: { bad: 1 } }, { seq: 1 },
  { status: 'submitted' }, { submitted_at: null }, { extra: 1 }, { created_at: old }, { updated_at: old }]) {
    await deny(commit('alice', ...start('alice', 1, true, bad)))
  }
  await allow(commit('alice', ...start()))
  await deny(commit('lead', ...confirm('lead', { required_slots: [] })))
  await deny(commit('alice', ...confirm('alice')))
  await deny(commit('lead', patch(cp, { selection_delegate: 'bob' })))
  await deny(commit('lead', patch(cp, { started: false })))
  await deny(commit('lead', patch(cp, { csv_sha256: 'a'.repeat(64) })))
  await allow(commit('bob', ...start('bob', 1, false)))
})

it('limits incident and decided changes by owner, range and state', async () => {
  await setup('alice')
  const edit = (data: DocumentData) => commit('alice', patch(ap(), data))
  await allow(edit({ incident: 'x'.repeat(1000) }))
  await deny(edit({ decided: 1 }))
  await deny(edit({ incident: 'x'.repeat(1001) }))
  await deny(commit('bob', patch(ap(), { incident: 'bad' })))
  await allow(commit('alice', ...start()))
  await allow(edit({ decided: 1, incident: '' }))
  for (const bad of [{ decided: -1 }, { decided: 101 }, { decided: 1.5 }, { incident: 'x'.repeat(1001) },
  { revision: 2 }, { csv_sha256: 'a'.repeat(64) }, { status: 'submitted' }, { status: 'withdrawn' }, { updated_at: old }]) {
    await deny(edit(bad))
  }
  await deny(commit('lead', patch(ap(), { required: 0 })))
})

it('validates decision values, map keys, immutable metadata and optimistic sequence', async () => {
  await setup('alice')
  await allow(commit('alice', ...start()))
  await deny(commit('bob', save()))
  await deny(commit('admin', save()))
  for (const bad of [{ seq: 0 }, { seq: 2 }, { decisions: { [slots[0]]: 1 } }, { decisions: { [slots[0]]: 'NO' } },
  { decisions: { other: '0' } }, { evidence: { other: 1 } }, { notes: deleteField() }, { updated_at: old },
  { video_sha256: 'f'.repeat(64) }, { audit_ref: 'x' }, { submitted_at: now }, { extra: true }]) {
    await deny(commit('alice', patch(ep(), { seq: 1, ...bad })))
  }
  const values = Object.fromEntries(ALLOWED_DECISIONS.map((v, i) => [slots[i], v]))
  await allow(commit('alice', patch(ep(), { seq: 1, decisions: values })))
  await deny(commit('alice', save()))
  await allow(commit('alice', save(2)))
})

it('limits keys to this case even when other slots exist in the catalog', async () => {
  const required_slots = slots.slice(0, 8)
  await setup('alice')
  await seed([cp, { ...specimen(), required_slots }], [ap(), { ...assignment(), required: 8 }])
  await allow(commit('alice', ...start()))
  for (const bad of [{ decisions: { [slots[8]]: '1' } }, { evidence: { [slots[8]]: 2 } }]) {
    await deny(commit('alice', patch(ep(), { seq: 1, ...bad })))
  }
  const subset = Object.fromEntries(required_slots.map(k => [k, '0']))
  await allow(commit('alice', patch(ep(), { seq: 1, decisions: subset }), patch(ap(), { decided: 8 })))
  const [send, log] = submit()
  await allow(commit('alice', send, log, patch(ap(), { status: 'submitted' })))
})

it('requires complete scores, both state changes and a fresh matching submission event', async () => {
  await setup('alice')
  await allow(commit('alice', ...start()))
  await deny(commit('alice', ...submit('alice', 1)))
  await allow(commit('alice', save(), patch(ap(), { decided: 100 })))
  const [send, log, mark] = submit()
  await deny(commit('alice', mark))
  await deny(commit('alice', send, log))
  await deny(commit('alice', send, mark))
  await deny(commit('alice', ...submit('alice', 3)))
  for (const bad of [{ actor_uid: 'bob' }, { actor_role: 'admin' }, { at: old }, { type: 'user_created' }, { target: ep('bob') }]) {
    await deny(commit('alice', ...submit('alice', 2, 1, bad)))
  }
  for (const bad of [{ submitted_at: old }, { updated_at: old }, { decisions: {} }, { notes: { run: 'changed' } }]) {
    await deny(commit('alice', patch(ep(), { ...send[1], ...bad }), log, mark))
  }
  await deny(commit('alice', log))
  await seed([log[0], { ...log[1], at: old }])
  await deny(commit('alice', send, mark))
  await allow(commit('alice', ...submit()))
  await deny(commit('alice', save(3)))
  await deny(commit('alice', patch(ep(), { seq: 3, status: 'draft' })))
  await deny(commit('lead', patch(ep(), { seq: 3, decisions: {} })))
  await deny(commit('alice', patch(ap(), { incident: 'late' })))
})

it('reopens into a distinct revision, optionally copying only the preceding decisions', async () => {
  await submitted('alice')
  await deny(commit('lead', reopen()[0], change('alice', 2)))
  for (const writes of [reopen(1), reopen(3), reopen(2, ''), reopen(2, 'x'.repeat(501))]) await deny(commit('lead', ...writes))
  await allow(commit('lead', ...reopen()))
  await allow(commit('alice', patch(ap(), { incident: 'review' })))
  await deny(commit('alice', patch(ap(), { decided: 1 })))
  await deny(commit('alice', ...start('alice', 2, false, { decisions: { [slots[0]]: '0' } })))
  await allow(commit('alice', ...start('alice', 2, false, { decisions })))
  await allow(commit('alice', ...submit('alice', 1, 2)))
  expect((await read('alice', ep())).data()?.seq).toBe(2)
  expect((await read('alice', ep('alice', 2))).data()?.status).toBe('submitted')
})

it.each(['assigned', 'reopened', 'in_progress', 'submitted'])('requires audited withdrawal from %s', async status => {
  await setup('alice')
  await seed([ap(), { ...assignment(), status }])
  await deny(commit('lead', withdraw()[0], change('alice', 0)))
  await allow(commit('lead', ...withdraw()))
  await deny(commit('lead', ...withdraw()))
  await deny(commit('alice', patch(ap(), { incident: 'x' })))
  await allow(commit('lead', ...reopen()))
  expect((await allow(read('alice', ep()))).exists()).toBe(false)
  await allow(commit('alice', ...start('alice', 2)))
})

it('requires adjacent versions in one audited batch and preserves the original records', async () => {
  await submitted('alice')
  const [supersede, log, next, nextRoster] = replace()
  await deny(commit('lead', next, nextRoster))
  await deny(commit('lead', supersede, log))
  await deny(commit('lead', supersede, next, nextRoster))
  await deny(commit('lead', supersede, log, ['cases/' + specimen(3).case_id, specimen(3)], initialRoster(specimen(3).case_id)))
  await allow(commit('lead', ...replace()))
  expect((await read('lead', cp)).data()?.superseded_by).toBe(specimen(2).case_id)
  await allow(read('alice', ep()))
  await deny(read('alice', next[0]))
  await deny(commit('lead', ...reopen()))
  await deny(commit('lead', ...confirm('lead')))
})

it('blocks work on superseded drafts and withdrawn assignments', async () => {
  await setup('alice', 'bob')
  await allow(commit('alice', ...start()))
  await allow(commit('lead', ...withdraw()))
  await deny(commit('alice', save()))
  await allow(commit('bob', ...start('bob', 1, false)))
  await allow(commit('lead', ...replace()))
  await deny(commit('bob', patch(ep('bob'), { seq: 1, decisions })))
})

it('requires two or three distinct, current, same-case submissions and an independent judge', async () => {
  await submitted('alice', 'bob')
  const create = (data: DocumentData = {}) => commit('judge', [jp, { ...adjudication, ...data }])
  await deny(commit('lead', [jp, { ...adjudication, adjudicator_uid: 'lead', adjudicator_code: 'LEAD' }]))
  await deny(commit('judge', ['adjudications/wrong', { ...adjudication, adjudication_id: 'wrong' }]))
  for (const bad of [{ based_on: [eid()] }, { based_on: [eid(), eid()] }, { based_on: [eid(), eid('bob'), 'missing'] },
  { based_on: [eid(), eid('bob'), 'x', 'y'] }, { seq: 1 }, { status: 'final' }, { finalized_at: now }, { extra: 1 },
  { adjudicator_uid: 'second' }, { created_at: old }, { final_decisions: { bad: '0' } }]) await deny(create(bad))
  await seed([ep('bob'), evaluation('bob')])
  await deny(create())
  await seed([ep('bob'), { ...evaluation('bob'), status: 'submitted', case_id: 'other' }])
  await deny(create())
  await submitted('alice', 'bob')
  await seed([ap(), { ...assignment(), status: 'submitted', revision: 2 }],
    [rp, { ...roster(), raters: { alice: 2, bob: 1 } }])
  await deny(create())
  await seed([ap(), { ...assignment(), status: 'in_progress', revision: 2 }], [ep('alice', 2), evaluation('alice', 2)])
  await deny(create())
  await deny(commit('judge', draftFor([eid('alice', 2), eid('bob')])))
  await submitted('alice', 'bob')
  await seed([ap('judge'), assignment('judge')])
  await deny(create())
  await allow(commit('lead', ...replace()))
  await deny(commit('second', [jp, { ...adjudication, adjudicator_uid: 'second', adjudicator_code: 'SECOND' }]))
})

it.each([2, 3])('adjudicates %i submissions, finalizes atomically and leaves evaluations untouched', async count => {
  const raters = ['alice', 'bob', 'carol'].slice(0, count)
  await setup(...raters)
  for (const [i, uid] of raters.entries()) {
    await allow(commit(uid, ...start(uid, 1, i === 0)))
    await allow(commit(uid, patch(ep(uid), { seq: 1, decisions }), patch(ap(uid), { decided: 100 })))
    await allow(commit(uid, ...submit(uid)))
  }
  const original = (await read('judge', ep())).data()
  const id = adjudicationIdFor(cid, raters.map(u => eid(u)))
  const path = 'adjudications/' + id
  await allow(commit('judge', [path, { ...adjudication, adjudication_id: id, based_on: raters.map(u => eid(u)) }]))
  const edit = patch(path, { seq: 1, final_decisions: decisions, justifications: { [slots[0]]: 'review' } })
  await deny(commit('second', edit))
  await deny(commit('judge', edit, patch(ep(), { decisions: {}, seq: 3 })))
  for (const bad of [{ seq: 2 }, { based_on: [] }, { final_decisions: { [slots[0]]: '2' } },
  { justifications: { unknown: 'x' } }, { updated_at: old }, { finalized_at: now }]) {
    await deny(commit('judge', patch(path, { seq: 1, ...bad })))
  }
  const finalize = (seq: number, data = {}) =>
    audited('judge', 'adjudication_final', patch(path, { status: 'final', material: verified, finalized_at: now, seq, ...data }))
  await deny(commit('judge', ...finalize(1)))
  await allow(commit('judge', edit))
  await deny(commit('judge', finalize(2)[0]))
  await deny(commit('judge', ...finalize(2, { finalized_at: old })))
  await deny(commit('judge', ...finalize(3)))
  await allow(commit('judge', ...finalize(2)))
  await deny(commit('judge', patch(path, { seq: 3, final_decisions: {} })))
  expect((await read('lead', path)).data()?.status).toBe('final')
  expect((await read('judge', ep())).data()).toEqual(original)
})

it('rechecks the sources at finalization', async () => {
  await submitted('alice', 'bob')
  await allow(commit('judge', [jp, adjudication]))
  await allow(commit('judge', patch(jp, { seq: 1, final_decisions: decisions })))
  await allow(commit('lead', ...reopen()))
  await deny(commit('judge', ...finish()))
})

it('enforces append-only audit shape, identity, timestamps, detail and management reads', async () => {
  await setup('alice')
  await allow(commit('alice', ...start()))
  await allow(commit('alice', save()))
  const [send, , mark] = submit()
  send[1].audit_ref = 'test'
  const path = 'audit_events/test'
  const entry = event('alice', 'evaluation_submitted', ep())
  const { detail, ...missing } = entry
  expect(detail).toBe('')
  await deny(commit('alice', send, mark, [path, missing]))
  for (const bad of [{ extra: 1 }, { actor_uid: 'bob' }, { actor_role: 'admin' }, { type: 'invalid' },
  { at: old }, { detail: 'x'.repeat(1001) }]) await deny(commit('alice', send, mark, [path, { ...entry, ...bad }]))
  await allow(commit('alice', send, mark, [path, { ...entry, detail: 'x'.repeat(1000) }]))
  await allow(read('admin', path))
  await allow(list('lead', 'audit_events'))
  await deny(read('alice', path))
  await deny(read('judge', path))
  await deny(commit('admin', [path, event('admin', 'user_created', 'users/alice')]))
})

it('denies deletes and unmatched paths, including subcollections', async () => {
  await submitted('alice', 'bob')
  await seed([jp, adjudication], ['audit_events/log', event('admin', 'user_updated', 'users/alice')])
  for (const path of ['users/alice', project, cp, rp, ap(), ep(), jp, 'audit_events/log']) {
    await deny(deleteDoc(doc(db('admin'), path)))
  }
  for (const path of ['unknown/one', cp + '/private/one']) {
    await deny(read('admin', path))
    await deny(commit('admin', [path, { extra: true }]))
  }
})

it('creates a bounded roster with its case, hidden from raters', async () => {
  await seed([project, campaign])
  await deny(commit('lead', [cp, specimen()]))
  await deny(commit('lead', initialRoster()))
  for (const bad of [{ case_id: 'x' }, { campaign_id: 'x' }, { changed: 1 }, { extra: true },
    { raters: [] }, { raters: { alice: '1' } }, roster(...Array.from({ length: 21 }, (_, i) => String(i)))]) {
    await deny(commit('lead', [cp, specimen()], [rp, { ...roster(), ...bad }]))
  }
  await allow(commit('lead', [cp, specimen()], initialRoster()))
  await deny(commit('lead', [ap(), assignment()]))
  await deny(commit('lead', [ap(), assignment()], patch(rp, { changed: 'alice', 'raters.alice': 2 })))
  await allow(commit('lead', [ap(), assignment()], change()))
  await deny(read('alice', rp))
  await deny(list('alice', 'rosters', where('case_id', '==', cid)))
  await deny(commit('alice', change('alice', 2)))
  await deny(commit('alice', [rp, roster()]))
  for (const uid of ['lead', 'admin', 'judge']) {
    expect((await allow(read(uid, rp))).data()?.raters).toEqual({ alice: 1 })
    await allow(list(uid, 'rosters'))
  }
})

it('binds exactly the declared roster change to the assignment after the write', async () => {
  await setup('alice')
  const bob: Write = [ap('bob'), assignment('bob')]
  await deny(commit('lead', change('alice', 2)))
  await deny(commit('lead', change('alice', 1)))
  await deny(commit('lead', patch(rp, { changed: 'alice', raters: { alice: '1' } })))
  await deny(commit('lead', change('alice', 0)))
  await deny(commit('lead', change('bob')))
  await deny(commit('lead', bob, change('bob', 2)))
  await deny(commit('lead', bob, patch(rp, { changed: 'alice', 'raters.bob': 1 })))
  await deny(commit('lead', bob, [ap('carol'), assignment('carol')],
    patch(rp, { changed: 'bob', 'raters.bob': 1, 'raters.carol': 1 })))
  await deny(commit('lead', bob, patch(rp, { changed: 'bob', 'raters.bob': 1, campaign_id: 'x' })))
  await allow(commit('lead', bob, change('bob')))
  await deny(commit('lead', ...withdraw().slice(0, 2)))
  await allow(commit('lead', ...withdraw()))
  await deny(commit('lead', ...reopen().slice(0, 2)))
  await deny(commit('lead', ...reopen().slice(0, 2), change()))
  await allow(commit('lead', ...reopen()))
  expect((await read('lead', rp)).data()?.raters).toEqual({ alice: 2, bob: 1 })
})

it('validates each laterality source and audits management changes only before start', async () => {
  await seed([project, campaign])
  const value = { ...specimen().laterality, hand: 'left', hand_source: 'original_record',
    foot: 'right', foot_source: 'documented_observation', direction: 'not_established',
    direction_source: 'original_record', note: 'x'.repeat(500) }
  const record = (uid: string, data = {}) => audited(uid, 'laterality_recorded',
    patch(cp, { laterality: { ...value, recorded_by: uid, ...data } }))
  await deny(commit('lead', [cp, { ...specimen(), laterality: { ...value, hand_source: 'unknown' } }], initialRoster()))
  await allow(commit('lead', [cp, { ...specimen(), laterality: value }], [rp, roster('alice')], [ap(), assignment()]))
  await deny(commit('alice', ...record('alice')))
  await deny(commit('lead', record('lead')[0]))
  for (const bad of [{ hand_source: 'unknown' }, { foot: 'unknown' }, { direction_source: 'unknown' },
    { hand: 'both' }, { foot_source: 'guess' }, { note: 'x'.repeat(501) }, { recorded_by: 'admin' },
    { recorded_by: null }, { extra: true }]) {
    await deny(commit('lead', ...record('lead', bad)))
  }
  await deny(commit('lead', ...audited('lead', 'laterality_recorded', patch(cp, { 'laterality.direction_source': deleteField(), 'laterality.recorded_by': 'lead' }))))
  await allow(commit('lead', ...record('lead')))
  await allow(commit('admin', ...record('admin', { hand: 'unknown', hand_source: 'unknown' })))
  await allow(commit('alice', ...start()))
  await deny(commit('lead', ...record('lead')))
})

it('binds assignment and evaluation to the correct campaign and case', async () => {
  await setup('alice')
  const other = 'C006__clip__v1'
  await seed(['campaigns/C006', { ...campaign, campaign_id: 'C006' }],
    ['cases/' + other, { ...specimen(), case_id: other, campaign_id: 'C006', started: true }])
  await deny(commit('lead', [ap('bob'), { ...assignment('bob'), campaign_id: 'C006' }], change('bob')))
  await deny(commit('alice', ...start('alice', 1, true, { case_id: other, campaign_id: 'C006' })))
  await deny(commit('alice', ...start('alice', 1, true, { campaign_id: 'C006' })))
  await allow(commit('alice', ...start()))
  await deny(commit('alice', patch(ep(), { seq: 1, case_id: other, campaign_id: 'C006' })))
})

it('freezes evaluation version and requires monotone active seconds through submission', async () => {
  await setup('alice')
  for (const bad of [{ active_sec: 1 }, { active_sec: '0' }, { application_version: 2 }, { application_version: 'x'.repeat(41) }]) {
    await deny(commit('alice', ...start('alice', 1, true, bad)))
  }
  await allow(commit('alice', ...start('alice', 1, true, { application_version: 'x'.repeat(40) })))
  await allow(commit('alice', patch(ep(), { seq: 1, active_sec: 2.5, decisions })))
  for (const bad of [{ active_sec: 2 }, { active_sec: '3' }, { active_sec: deleteField() }, { application_version: '3' }]) {
    await deny(commit('alice', patch(ep(), { seq: 2, ...bad })))
    const [send, log, mark] = submit()
    await deny(commit('alice', patch(ep(), { ...send[1], ...bad }), log, mark))
  }
  const [send, log, mark] = submit()
  await allow(commit('alice', patch(ep(), { ...send[1], active_sec: 3 }), log, mark))
})

it.each(['disabled', 'withdrawn', 'superseded'])('blocks saving and submitting an open draft when %s', async state => {
  await setup('alice')
  await allow(commit('alice', ...start()))
  await allow(commit('alice', save()))
  if (state === 'disabled') {
    await allow(commit('admin', ...audited('admin', 'user_updated', patch('users/alice', { status: 'disabled' }))))
  } else await allow(commit('lead', ...(state === 'withdrawn' ? withdraw() : replace())))
  await deny(commit('alice', save(2)))
  await deny(commit('alice', ...submit()))
})

it('rejects orphan, malformed and previously referenced events', async () => {
  await setup('alice')
  for (const target of [ep(), cp, rp, 'cases/', cp + '/x', 'users', 'users/alice']) {
    await deny(commit('alice', ['audit_events/seed', event('alice', 'evaluation_submitted', target)]))
  }
  await deny(commit('alice', ...start('alice', 1, true, { audit_ref: 'fake' }),
    ['audit_events/fake', event('alice', 'evaluation_submitted', ep())]))
})

// Hash the supplied order independently so noncanonical lists have a matching digest.
function draftFor(based_on: string[], overrides: DocumentData = {}): Write {
  const adjudication_id = cid + '__adj_' + createHash('sha256').update(based_on.join('|')).digest('hex')
  const data = { ...adjudication, adjudication_id, based_on, final_decisions: decisions, ...overrides }
  return ['adjudications/' + data.adjudication_id, data]
}
function closeDraft(path: string, material: unknown = verified, seq = 1) {
  return audited('judge', 'adjudication_final', patch(path, { seq, status: 'final', finalized_at: now, material }))
}
async function score(uid: string, revision = 1) {
  await allow(commit(uid, ...start(uid, revision, false)))
  await allow(commit(uid, patch(ep(uid, revision), { seq: 1, decisions })))
  await allow(commit(uid, ...submit(uid, 2, revision)))
}
async function addCarol() {
  await allow(commit('lead', [ap('carol'), assignment('carol')], change('carol')))
  await score('carol')
}
const pair = [eid(), eid('bob')]
const trio = [...pair, eid('carol')]

it('requires the lowercase digest of exactly the sorted source ids and a bounded immutable version', async () => {
  await submitted('alice', 'bob')
  expect(draftFor(pair)[0]).toBe(jp)
  for (const ids of [[...pair].reverse(), [eid(), eid()], [eid()], [...trio, eid('other')]]) {
    await deny(commit('judge', draftFor(ids)))
  }
  for (const bad of [{ adjudication_id: cid + '__adj_' + '0'.repeat(64) },
    { adjudication_id: cid + '__adj_' + adjudication.adjudication_id.slice(-64).toUpperCase() },
    { material: verified }, { application_version: false }, { application_version: 'x'.repeat(41) },
    { final_decisions: { [slots[0]]: 'invalid' } }]) {
    await deny(commit('judge', draftFor(pair, bad)))
  }
  await allow(commit('judge', draftFor(pair, { application_version: 'x'.repeat(40) })))
  await deny(commit('judge', patch(jp, { seq: 1, application_version: '3' })))
  await deny(commit('judge', patch(jp, { seq: 1, material: verified })))
  const [final, log] = closeDraft(jp)
  await deny(commit('judge', patch(jp, { ...final[1], application_version: '3' }), log))
})

it('rejects omitted raters and compares not_required against every source including the third', async () => {
  await submitted('alice', 'bob', 'carol')
  await deny(commit('judge', draftFor(pair)))
  await deny(commit('judge', draftFor([eid(), eid('carol'), eid('bob')])))
  const changed = { ...decisions, [slots[0]]: '0' }
  await seed([ep('carol'), { ...evaluation('carol'), status: 'submitted', decisions: changed, submitted_at: now }])
  const draft = draftFor(trio)
  await allow(commit('judge', draft))
  for (const material of [null, { ...verified, state: 'unknown' }, { ...verified, extra: 1 },
    { ...verified, video_sha256: 'f'.repeat(64) }, { ...verified, csv_sha256: 'a'.repeat(64) },
    { ...verified, state: 'not_required' }]) {
    await deny(commit('judge', ...closeDraft(draft[0], material)))
  }
  await allow(commit('judge', ...closeDraft(draft[0])))
})

it('permits not_required only while every final decision matches all sources', async () => {
  await submitted('alice', 'bob', 'carol')
  const draft = draftFor(trio, { final_decisions: { ...decisions, [slots[0]]: '0' } })
  await allow(commit('judge', draft))
  const material = { ...verified, state: 'not_required' }
  await deny(commit('judge', ...closeDraft(draft[0], material)))
  await allow(commit('judge', patch(draft[0], { seq: 1, final_decisions: decisions })))
  await allow(commit('judge', ...closeDraft(draft[0], material, 2)))
})

it.each(['replace', 'add', 'withdraw', 'reopen', 'supersede', 'disable'])('blocks both draft operations after %s', async action => {
  const three = action === 'withdraw'
  await submitted(...(three ? ['alice', 'bob', 'carol'] : ['alice', 'bob']))
  const draft = draftFor(three ? trio : pair)
  await allow(commit('judge', draft))
  if (action === 'replace' || three) await allow(commit('lead', ...withdraw('bob')))
  if (action === 'replace' || action === 'add') await addCarol()
  if (action === 'reopen') await allow(commit('lead', ...reopen()))
  if (action === 'supersede') await allow(commit('lead', ...replace()))
  if (action === 'disable') {
    await allow(commit('admin', ...audited('admin', 'user_updated', patch('users/judge', { status: 'disabled' }))))
  }
  await deny(commit('judge', patch(draft[0], { seq: 1, final_decisions: decisions })))
  await deny(commit('judge', ...closeDraft(draft[0])))
  if (action === 'replace' || three) await allow(commit('judge', draftFor([eid(), eid('carol')])))
  if (action === 'add') await allow(commit('judge', draftFor(trio)))
})

it('keeps old finals readable and immutable across addition and withdrawal', async () => {
  await submitted('alice', 'bob')
  await allow(commit('judge', draftFor(pair)))
  await allow(commit('judge', ...closeDraft(jp)))
  const original = (await read('judge', jp)).data()
  await addCarol()
  const next = draftFor(trio)
  await allow(commit('judge', next))
  await allow(commit('judge', ...closeDraft(next[0])))
  await allow(commit('lead', ...withdraw('bob')))
  await allow(commit('judge', draftFor([eid(), eid('carol')])))
  await deny(commit('judge', patch(jp, { seq: 2, final_decisions: {} })))
  await deny(commit('judge', draftFor(pair)))
  await deny(deleteDoc(doc(db('lead'), jp)))
  expect((await allow(read('judge', jp))).data()).toEqual(original)
  expect((await allow(read('lead', next[0]))).data()?.status).toBe('final')
})

it('distinguishes equal revision sums and rejects the wrong revision for either rater', async () => {
  await submitted('alice', 'bob')
  const a2 = draftFor([eid('alice', 2), eid('bob')])
  const b2 = draftFor([eid(), eid('bob', 2)])
  expect(a2[0]).not.toBe(b2[0])
  await allow(commit('lead', ...reopen()))
  await score('alice', 2)
  await deny(commit('judge', b2))
  await allow(commit('judge', a2))
  await allow(commit('lead', ...reopen(2, 'Review', 'bob')))
  await score('bob', 2)
  await deny(commit('judge', ...closeDraft(a2[0])))
  await deny(commit('judge', b2))
  await allow(commit('judge', draftFor([eid('alice', 2), eid('bob', 2)])))

  // The other possible history reaches 1+2, never by decrementing Alice.
  await reset()
  await submitted('alice', 'bob')
  await allow(commit('lead', ...reopen(2, 'Review', 'bob')))
  await score('bob', 2)
  await deny(commit('judge', a2))
  await allow(commit('judge', b2))
})

it('keeps case and own history readable after withdrawal without opening other records', async () => {
  await setup('alice', 'bob')
  await allow(commit('alice', ...start()))
  await allow(commit('lead', ...withdraw('bob')))
  const shared = (await allow(read('bob', cp))).data()
  expect(shared?.started).toBe(true)
  expect(shared?.selection_delegate).toBe('alice')
  await allow(read('bob', ap('bob')))
  for (const path of [rp, ap(), ep(), project, 'users/alice']) await deny(read('bob', path))
  await deny(commit('bob', ...start('bob', 1, false)))
  await allow(commit('lead', ...withdraw()))
  await allow(read('alice', ep()))
  await deny(commit('alice', save()))
})
