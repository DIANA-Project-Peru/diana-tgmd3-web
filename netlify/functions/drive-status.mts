import { createDriveStatusHandler } from '../lib/links.ts'

export const config = { path: '/api/drive-status' }
export default createDriveStatusHandler({ env: process.env, fetch, now: Date.now })
