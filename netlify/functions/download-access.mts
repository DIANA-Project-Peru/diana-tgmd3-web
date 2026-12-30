import { createDownloadAccessHandler } from '../lib/download.ts'

export const config = { path: '/api/download-access' }
export default createDownloadAccessHandler({ env: process.env, fetch, now: Date.now })
