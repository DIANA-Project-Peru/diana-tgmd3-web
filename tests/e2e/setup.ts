import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeCsv } from '../unit/fixtures.ts'

/** DIANA_E2E_CACHE permite ejecutar dos suites a la vez sin compartir archivos. */
export const SYNTHETIC = process.env.DIANA_E2E_CACHE ?? join(process.cwd(), 'node_modules/.cache/diana-e2e')

/** Carpeta sintética: AV1 con numeración de fotogramas, sin personas. */
export default function setup() {
  const folder = join(SYNTHETIC, 'Videos')
  mkdirSync(folder, { recursive: true })
  const source = join(SYNTHETIC, 'base-304s.mp4')
  if (!existsSync(source)) {
    const clip = join(SYNTHETIC, 'clip.mp4')
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=60000/1001:duration=8', '-c:v', 'libaom-av1', '-usage', 'realtime', '-cpu-used', '8', '-crf', '45', '-g', '60', '-pix_fmt', 'yuv420p', clip])
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-stream_loop', '37', '-i', clip, '-c', 'copy', '-movflags', '+faststart', source])
  }
  const sha = createHash('sha256').update(readFileSync(source)).digest('hex')
  for (const [id, counts] of [['SYN_0001', {}], ['SYN_0002', { kick: 3 }]] as const) {
    copyFileSync(source, join(folder, `${id}.mp4`))
    writeFileSync(join(folder, `${id}.csv`), makeCsv(id, counts, sha))
  }
  writeFileSync(join(folder, 'SYN_0003.csv'), makeCsv('SYN_0003'))
  // Tiempos que no caben en el video (dura 304 s; el CSV llega a 315).
  const short = join(SYNTHETIC, 'Corto')
  mkdirSync(short, { recursive: true })
  copyFileSync(source, join(short, 'X_01.mp4'))
  writeFileSync(join(short, 'X_01.csv'), makeCsv('X_01', { kick: 5, run: 4 }, sha))
  const pilot = join(SYNTHETIC, 'Piloto')
  mkdirSync(pilot, { recursive: true })
  for (const [id, counts] of [['P_01', {}], ['P_02', {}], ['P_03', {}], ['P_04', {}], ['P_05', { kick: 3 }], ['P_06', { run: 3, hop: 3 }]] as const) {
    copyFileSync(source, join(pilot, `${id}.mp4`))
    writeFileSync(join(pilot, `${id}.csv`), makeCsv(id, counts, sha))
  }
}
