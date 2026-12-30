import { createAccessPlanHandler } from '../lib/plan.ts'

export const config = { path: '/api/access-plan' }
export default createAccessPlanHandler({ env: process.env, fetch, now: Date.now })
