import { createAccessRunHandler } from '../lib/run.ts'

export const config = { path: '/api/access-run' }
export default createAccessRunHandler({ env: process.env, fetch, now: Date.now })
