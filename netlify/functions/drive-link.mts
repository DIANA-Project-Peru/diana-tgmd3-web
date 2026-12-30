import { createDriveLinkHandler } from '../lib/links.ts'

export const config = { path: '/api/drive-link' }
export default createDriveLinkHandler({ env: process.env, fetch, now: Date.now })
