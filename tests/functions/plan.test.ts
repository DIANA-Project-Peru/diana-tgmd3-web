import { expect, test } from 'vitest'
import { plan } from '../../netlify/lib/plan.ts'
import { materialIdFor } from '../../src/domain/distribution/types.ts'
import type { DriveGrant } from '../../src/domain/distribution/types.ts'

function inventory(count = 1) {
  const cases = Array.from({ length: count }, (_, i) => ({
    campaign_id: 'main',
    case_id: 'c' + i,
    video_id: 'v' + i,
    status: 'active',
    video_sha256: 'abc',
    csv_sha256: 'def',
  }))
  const users = ['a', 'b', 'c'].map((uid) => ({ uid, role: 'rater', code: uid, status: 'active' }))
  return {
    cases,
    users,
    links: users.map(({ uid }) => ({ uid, state: 'linked', google_email: uid + '@example.org' })),
    assignments: cases.map(({ case_id, campaign_id }, i) => ({
      case_id,
      campaign_id,
      assignment_id: 'a' + i,
      rater_uid: i < 39 ? 'a' : 'b',
      status: 'assigned',
    })),
    materials: cases.map(({ video_id }) => ({
      video_id,
      material_id: materialIdFor(video_id, 'abc', 'def'),
      drive_video_id: video_id,
      drive_csv_id: 'csv' + video_id,
    })),
    grants: [],
  } as unknown as Parameters<typeof plan>[0]
}
function existing() {
  const data = inventory()
  data.grants.push({
    ...plan(data).ops[0],
    grant_id: 'a__v0',
    state: 'active',
    permission_id: 'p',
    updated_at: '',
    error: '',
  } as DriveGrant)
  return data
}
test('77 definitive cases 39/38 and a shared 12-case pilot', () => {
  const input = inventory(77)
  expect(plan(input).ops).toHaveLength(154)
  expect(plan(input, { uid: 'a' }).ops).toHaveLength(78)
  expect(plan(input, { uid: 'b' }).ops).toHaveLength(76)
  for (let i = 0; i < 12; i++) {
    const c = { ...input.cases[i], campaign_id: 'pilot', case_id: 'p' + i }
    input.cases.push(c)
    for (const uid of ['a', 'b', 'c'])
      input.assignments.push({
        ...input.assignments[i],
        case_id: c.case_id,
        campaign_id: 'pilot',
        rater_uid: uid,
        assignment_id: c.case_id + uid,
      })
  }
  expect(plan(input).ops).toHaveLength(202)
  expect(plan(input, { campaign_id: 'pilot' }).ops).toHaveLength(72)
})
test('another lot still requires the file even outside the scope', () => {
  const d = existing()
  d.assignments.push({ ...d.assignments[0], assignment_id: 'other', campaign_id: 'other', case_id: 'other' })
  d.cases.push({ ...d.cases[0], campaign_id: 'other', case_id: 'other' })
  d.assignments[0].status = 'withdrawn'
  expect(plan(d, { campaign_id: 'main' }).ops).toEqual([])
  expect(plan(d).summary.unchanged).toBe(1)
})
test.each(['withdrawn', 'disabled', 'external', 'email', 'missing', 'unlinked', 'review'])('%s', (mode) => {
  const d = existing()
  if (mode === 'withdrawn') d.assignments[0].status = 'withdrawn'
  if (mode === 'disabled') d.users[0].status = 'disabled'
  if (mode === 'external') {
    d.grants[0].state = 'external'
    d.assignments = []
  }
  if (mode === 'email') d.links[0].google_email = 'new@example.org'
  if (mode === 'missing') d.materials[0].drive_csv_id = null
  if (mode === 'unlinked') d.links = []
  if (mode === 'review') {
    d.users[0].role = 'adjudicator'
    d.assignments = []
    d.grants[0].reasons = ['review:c0']
  }
  const { summary, ops } = plan(d)
  expect(summary.revoke).toBe(['external', 'review'].includes(mode) ? 0 : 1)
  if (mode === 'review') expect(summary.unchanged).toBe(1)
  if (mode === 'email') expect(ops.map((o) => o.action)).toEqual(['revoke', 'grant', 'grant'])
  if (mode === 'missing') expect(summary.missing_material).toEqual(['v0'])
  if (mode === 'unlinked') expect(summary.unlinked).toEqual(['a'])
})
