// Tiempo activo de evaluación. Suma los intervalos entre señales de actividad
// (teclado, puntero, video en reproducción). Un intervalo mayor que `idleMs`
// se considera pausa y no cuenta. No registra qué se hizo ni cuándo.
export class ActivityMeter {
  private last: number | null = null
  private ms = 0
  private readonly idleMs: number
  private readonly now: () => number

  constructor(idleMs = 60_000, now: () => number = () => performance.now()) {
    this.idleMs = idleMs
    this.now = now
  }

  signal() {
    const t = this.now()
    if (this.last !== null && t - this.last <= this.idleMs) this.ms += t - this.last
    this.last = t
  }

  /** La pestaña deja de verse: cierra el intervalo en curso. */
  pause() {
    if (this.last !== null) this.signal()
    this.last = null
  }

  /** Segundos acumulados que el servidor aún no confirmó. */
  pending() { return Math.round(this.ms / 100) / 10 }

  confirm(seconds: number) { this.ms = Math.max(0, this.ms - seconds * 1000) }
}
