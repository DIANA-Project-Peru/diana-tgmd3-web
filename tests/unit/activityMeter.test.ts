import { expect, test } from 'vitest'
import { ActivityMeter } from '../../src/state/activityMeter.ts'

test('suma actividad, descarta pausas largas y pestañas ocultas', () => {
  let t = 0
  const m = new ActivityMeter(60_000, () => t)
  const at = (s: number) => { t = s * 1000; m.signal() }
  at(0); at(30); at(80); expect(m.pending()).toBe(80)
  at(200); expect(m.pending()).toBe(80) // 120 s sin señales: pausa
  at(210); expect(m.pending()).toBe(90)
  t = 220_000; m.pause(); expect(m.pending()).toBe(100)
  at(230); expect(m.pending()).toBe(100)
  m.confirm(100); expect(m.pending()).toBe(0)
})
