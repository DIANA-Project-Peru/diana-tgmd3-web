import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeCsv } from '../unit/fixtures.ts'

export const SYNTHETIC = join(process.cwd(), 'node_modules/.cache/diana-e2e')

/** Carpeta sintética: AV1 con numeración de fotogramas, sin personas. */
export default function setup() {
  const folder = join(SYNTHETIC, 'Videos')
  mkdirSync(folder, { recursive: true })
  const source = join(SYNTHETIC, 'base.mp4')
  if (!existsSync(source)) {
    const clip = join(SYNTHETIC, 'clip.mp4')
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=60000/1001:duration=8', '-c:v', 'libaom-av1', '-usage', 'realtime', '-cpu-used', '8', '-crf', '45', '-g', '60', '-pix_fmt', 'yuv420p', clip])
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-stream_loop', '34', '-i', clip, '-c', 'copy', '-movflags', '+faststart', source])
  }
  const sha = createHash('sha256').update(readFileSync(source)).digest('hex')
  for (const [id, counts] of [['SYN_0001', {}], ['SYN_0002', { kick: 3 }]] as const) {
    copyFileSync(source, join(folder, `${id}.mp4`))
    writeFileSync(join(folder, `${id}.csv`), makeCsv(id, counts, sha))
  }
  writeFileSync(join(folder, 'SYN_0003.csv'), makeCsv('SYN_0003'))
}
