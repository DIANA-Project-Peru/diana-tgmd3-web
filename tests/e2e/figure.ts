// Video sintético con una figura articulada: sirve para valorar el reproductor
// sin usar imágenes de participantes. Se genera una vez y queda en la caché.
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { chromium } from '@playwright/test'

const FPS = 20

/** Dibuja en la página el fotograma `t`: carrera en locomoción, golpeo o lanzamiento con pelota. */
function draw(t: number) {
  const canvas = document.querySelector('canvas')!
  const x = canvas.getContext('2d')!
  const [W, H] = [canvas.width, canvas.height]
  const wall = x.createLinearGradient(0, 0, 0, H)
  wall.addColorStop(0, '#dfe5ea'); wall.addColorStop(0.72, '#eef1f3'); wall.addColorStop(0.721, '#c9b79f'); wall.addColorStop(1, '#b7a288')
  x.fillStyle = wall; x.fillRect(0, 0, W, H)
  x.strokeStyle = '#ffffffb0'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, H * 0.86); x.lineTo(W, H * 0.86); x.stroke()
  for (const c of [0.08, 0.92]) { x.fillStyle = '#e2701f'; x.beginPath(); x.moveTo(W * c - 16, H * 0.86); x.lineTo(W * c, H * 0.77); x.lineTo(W * c + 16, H * 0.86); x.fill() }
  const local = t % 10
  const ball = t >= 130
  const u = Math.min(1, local / 5)
  const phase = local * Math.PI * 2 * 1.5
  const hipX = ball ? W * 0.42 : W * (0.16 + 0.66 * u)
  const hipY = H * 0.6 - (ball ? 0 : Math.abs(Math.sin(phase)) * 16)
  const swing = ball ? -2.4 + 3 * Math.min(1, Math.max(0, (local % 2.5) - 0.9) / 0.4) : 0
  const limb = (x0: number, y0: number, a1: number, l1: number, a2: number, l2: number, color: string) => {
    const [kx, ky] = [x0 + Math.sin(a1) * l1, y0 + Math.cos(a1) * l1]
    const [ex, ey] = [kx + Math.sin(a2) * l2, ky + Math.cos(a2) * l2]
    x.strokeStyle = color; x.lineWidth = 17; x.lineCap = 'round'; x.lineJoin = 'round'
    x.beginPath(); x.moveTo(x0, y0); x.lineTo(kx, ky); x.lineTo(ex, ey); x.stroke()
    x.fillStyle = '#fff'; for (const [jx, jy] of [[x0, y0], [kx, ky]]) { x.beginPath(); x.arc(jx, jy, 4, 0, 7); x.fill() }
    return [ex, ey]
  }
  const lean = ball ? 0.05 : 0.16
  const [shX, shY] = [hipX + Math.sin(lean) * 112, hipY - Math.cos(lean) * 112]
  const leg = (p: number) => { const a = ball ? p : Math.sin(phase + p) * 0.75; return [a, ball ? p * 0.4 : a - 0.25 - Math.max(0, Math.cos(phase + p)) * 1.1] }
  const arm = (p: number) => { const a = Math.sin(phase + p) * 0.8; return [a, a + 1.4] }
  const [far, near] = [leg(ball ? -0.35 : Math.PI), leg(ball ? 0.35 : 0)]
  limb(hipX, hipY, far[0], 78, far[1], 78, '#5b6b86')
  const back = ball ? [swing + 3.4, swing + 3.6] : arm(0)
  limb(shX, shY, back[0], 56, back[1], 50, '#5b6b86')
  x.strokeStyle = '#33415c'; x.lineWidth = 30; x.beginPath(); x.moveTo(hipX, hipY); x.lineTo(shX, shY); x.stroke()
  limb(hipX, hipY, near[0], 78, near[1], 78, '#33415c')
  const front = ball ? [swing + 3.2, swing + 3.4] : arm(Math.PI)
  const hand = limb(shX, shY, front[0], 56, front[1], 50, '#33415c')
  x.fillStyle = '#33415c'; x.beginPath(); x.arc(shX + 10, shY - 40, 27, 0, 7); x.fill()
  if (ball) {
    x.strokeStyle = '#8a5a2b'; x.lineWidth = 11; x.beginPath(); x.moveTo(hand[0], hand[1]); x.lineTo(hand[0] + Math.sin(swing + 3.3) * 105, hand[1] + Math.cos(swing + 3.3) * 105); x.stroke()
    const hit = Math.max(0, (local % 2.5) - 1.25)
    x.strokeStyle = '#555'; x.lineWidth = 7; x.beginPath(); x.moveTo(W * 0.56, H * 0.86); x.lineTo(W * 0.56, H * 0.55); x.stroke()
    x.fillStyle = '#d8b11e'; x.beginPath(); x.arc(W * 0.56 + hit * 620, H * 0.52 - hit * 60, 15, 0, 7); x.fill()
  }
}

/** Cada bloque de 10 s se dibuja una vez y se repite sin volver a codificar. */
export async function figureVideo(target: string) {
  if (existsSync(target)) return
  const browser = await chromium.launch({ channel: 'chromium' })
  const clip = async (name: string, start: number) => {
    const page = await browser.newPage()
    await page.setContent('<canvas width="960" height="540"></canvas>')
    await page.evaluate(`window.draw = ${draw.toString()}`)
    const frames = await page.evaluate(([from, fps]) => Array.from({ length: fps * 10 }, (_, i) => { (window as unknown as { draw(t: number): void }).draw(from + i / fps); return document.querySelector('canvas')!.toDataURL('image/jpeg', 0.9).slice(23) }), [start, FPS])
    const file = join(dirname(target), name)
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libaom-av1', '-usage', 'realtime', '-cpu-used', '8', '-crf', '38', '-g', String(FPS), '-pix_fmt', 'yuv420p', file], { input: Buffer.concat(frames.map((f) => Buffer.from(f, 'base64'))) })
    return `file '${file}'`
  }
  const [run, strike] = await Promise.all([clip('figura-carrera.mp4', 0), clip('figura-pelota.mp4', 130)])
  await browser.close()
  const list = `${target}.txt`
  writeFileSync(list, [...Array<string>(13).fill(run), ...Array<string>(18).fill(strike)].join('\n'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', target])
}
