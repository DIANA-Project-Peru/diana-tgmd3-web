import { useCallback, useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type Ref } from 'react'
import { formatTime } from './format.ts'
import { Icon } from './Icon.tsx'

export const SPEEDS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5] as const
const MARGINS = [0, 0.25, 0.5, 1] as const
const ZOOMS = [1, 1.5, 2, 3] as const
const seconds = (value: number) => `${value.toFixed(2).replace('.', ',').replace('-', '−')} s`

export interface PlayerHandle {
  toggle(): void
  restart(): void
  step(frames: number): void
  skip(seconds: number): void
  toggleLoop(): void
  changeSpeed(direction: 1 | -1): void
  toggleFullscreen(): void
  seek(time: number): void
  time(): number
}

export interface PlayerSegment { id: string; start: number; end: number; label: string }
/** Instante anotado como evidencia, en segundos del video original. */
export interface PlayerMark { time: number; text: string; label: string; active: boolean }

interface Props {
  file: File
  fps: number | null
  segment: PlayerSegment
  onDuration?: (seconds: number) => void
  /** El archivo dejó de poder leerse o decodificarse. */
  onFailure?: () => void
  marks?: readonly PlayerMark[]
  /** Oculta los paneles laterales para dar más superficie al video. */
  wide?: boolean
  onWide?: () => void
  ref?: Ref<PlayerHandle>
}

/**
 * Reproduce solo el intervalo del segmento. El archivo se lee mediante una URL
 * local (blob:) y se libera al cambiar de video. El paso por fotograma es
 * aproximado: HTMLVideoElement no garantiza precisión exacta.
 */
export function SegmentPlayer({ file, fps, segment, onDuration, onFailure, marks = [], wide, onWide, ref }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  /** Inicio del último fotograma presentado, o del pedido si el salto está en curso. */
  const shown = useRef(segment.start)
  const started = useRef(false)
  const [duration, setDuration] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [margin, setMargin] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [muted, setMuted] = useState(true)
  /** Tiempo bajo el puntero, para saber adónde irá el clic. */
  const [hover, setHover] = useState<number | null>(null)
  const [position, setPosition] = useState(segment.start)
  const rate = fps ?? 30
  const from = Math.max(0, segment.start - margin)
  const to = Math.min(duration ?? Infinity, segment.end + margin)

  useEffect(() => {
    const element = video.current!
    const url = URL.createObjectURL(file)
    element.src = url
    if (attempt > 0) element.load()
    return () => {
      element.pause()
      element.removeAttribute('src')
      element.load()
      URL.revokeObjectURL(url)
    }
  }, [file, attempt])

  const seek = useCallback((time: number) => {
    const element = video.current
    if (!element || element.readyState === 0) return
    const target = Math.min(Math.max(time, from), Math.max(from, to - 0.25 / rate))
    shown.current = target
    element.currentTime = target
    setPosition(target)
  }, [from, to, rate])

  const play = useCallback(() => {
    void video.current?.play().catch(() => { /* interrumpido por una pausa o un cambio */ })
  }, [])

  // Al cambiar de segmento va a su inicio y, salvo la primera vez, reproduce.
  useEffect(() => {
    if (duration === null) return
    seek(from)
    if (started.current) play()
    started.current = true
    // `from` cambia con el margen, que tiene su propio control.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment.id, segment.start, duration])

  useEffect(() => { if (video.current) video.current.playbackRate = speed }, [speed, duration])

  useEffect(() => {
    const element = video.current!
    let raf = 0
    let callback = 0
    const precise = typeof (element as Partial<HTMLVideoElement>).requestVideoFrameCallback === 'function'
    const onFrame = (_: number, meta: { mediaTime: number }) => {
      // En pausa, un aviso tardío puede describir el fotograma previo al último salto.
      if (!element.paused || Math.abs(element.currentTime - meta.mediaTime) <= 1.01 / rate) {
        shown.current = meta.mediaTime
        setPosition(meta.mediaTime)
      }
      callback = element.requestVideoFrameCallback(onFrame)
    }
    if (precise) callback = element.requestVideoFrameCallback(onFrame)
    const limit = () => {
      if (!element.paused && !element.seeking) {
        if (!precise) { shown.current = element.currentTime; setPosition(element.currentTime) }
        if (element.currentTime >= to || element.ended || element.currentTime < from - 0.25) {
          if (loop) { element.currentTime = from; if (element.ended) play() }
          else { element.pause(); element.currentTime = Math.max(from, to - 0.5 / rate) }
        }
      }
    }
    const tick = () => { limit(); raf = requestAnimationFrame(tick) }
    tick()
    // rAF se detiene en pestañas ocultas; timeupdate mantiene el límite.
    element.addEventListener('timeupdate', limit)
    element.addEventListener('ended', limit)
    return () => {
      cancelAnimationFrame(raf)
      if (precise) element.cancelVideoFrameCallback(callback)
      element.removeEventListener('timeupdate', limit)
      element.removeEventListener('ended', limit)
    }
  }, [from, to, loop, rate, play])

  const toggle = useCallback(() => {
    const element = video.current!
    if (!element.paused) return element.pause()
    if (element.currentTime >= to - 1 / rate) seek(from)
    play()
  }, [from, to, rate, seek, play])

  const step = useCallback((frames: number) => {
    video.current?.pause()
    // Apunta al centro del fotograma de destino para tolerar el redondeo.
    const target = shown.current + frames / rate
    seek(target + 0.5 / rate)
    // Pulsaciones rápidas: la siguiente parte del fotograma pedido aunque aún no se vea.
    shown.current = Math.min(Math.max(target, from), to)
  }, [rate, seek, from, to])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void frame.current?.requestFullscreen?.().catch(() => {})
  }, [])

  const changeSpeed = useCallback((direction: 1 | -1) => {
    setSpeed((s) => SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, SPEEDS.indexOf(s as (typeof SPEEDS)[number]) + direction))])
  }, [])

  useImperativeHandle(ref, () => ({
    toggle, step, seek, changeSpeed, toggleFullscreen,
    restart: () => { seek(from); play() },
    skip: (seconds) => seek((video.current?.currentTime ?? from) + seconds),
    toggleLoop: () => setLoop((l) => !l),
    time: () => shown.current,
  }), [toggle, step, seek, changeSpeed, toggleFullscreen, from, play])

  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current || zoom === 1) return
    const box = e.currentTarget.getBoundingClientRect()
    const [dx, dy] = [e.clientX - drag.current.x, e.clientY - drag.current.y]
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.current.moved = true
    drag.current = { x: e.clientX, y: e.clientY, moved: drag.current.moved }
    const limit = (value: number) => Math.min((zoom - 1) / 2, Math.max(-(zoom - 1) / 2, value))
    setPan((p) => ({ x: limit(p.x + dx / box.width), y: limit(p.y + dy / box.height) }))
  }

  const length = Math.max(0.001, to - from)
  const near = (t: number, edge: number) => Math.abs(t - edge) / length < 0.08
  const percent = (t: number) => `${Math.min(100, Math.max(0, ((t - from) / length) * 100))}%`

  return (
    <div className="player" ref={frame}>
      <div
        className={`player-view${zoom > 1 ? ' zoomed' : ''}`}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={onPointerMove}
        onPointerUp={() => { if (drag.current && !drag.current.moved && !failed) toggle(); drag.current = null }}
        onPointerCancel={() => { drag.current = null }}
      >
        <video
          ref={video} playsInline muted={muted} preload="auto" disablePictureInPicture data-testid="video"
          style={{ transform: `translate(${pan.x * 100}%, ${pan.y * 100}%) scale(${zoom})` }}
          onLoadedMetadata={(e) => { setFailed(false); setDuration(e.currentTarget.duration); onDuration?.(e.currentTarget.duration) }}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { if (video.current?.getAttribute('src')) { setFailed(true); onFailure?.() } }}
        />
        {failed && (
          <div className="player-error" role="alert" onPointerDown={(e) => e.stopPropagation()}>
            <p>No se puede reproducir este MP4. Si el archivo cambió o se desconectó el disco, vuelva a abrir la carpeta. Los videos usan AV1: use Chrome o Edge actualizados.</p>
            <button type="button" onClick={() => { setFailed(false); setDuration(null); started.current = false; setAttempt((n) => n + 1) }}>Reintentar</button>
          </div>
        )}
        <span className="player-tag">{segment.label}</span>
      </div>
      <div className="player-bar">
        <div
          className="timeline" onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(); setHover(from + Math.min(1, Math.max(0, (e.clientX - box.left - 7) / (box.width - 14))) * length) }}
        >
          <div className="timeline-track">
            <div className="timeline-core" style={{ left: percent(segment.start), right: `calc(100% - ${percent(segment.end)})` }} />
            <div className="timeline-played" style={{ left: percent(segment.start), width: `calc(${percent(Math.min(position, segment.end))} - ${percent(segment.start)})` }} />
          </div>
          {hover !== null && <output style={{ left: `calc(7px + (100% - 14px) * ${(hover - from) / length})` }}>{seconds(hover - segment.start)}</output>}
          <input
            type="range" min={from} max={to} step={0.001} value={Math.min(to, Math.max(from, position))} aria-label="Posición en el segmento"
            aria-valuetext={`${(position - segment.start).toFixed(2)} segundos`} onChange={(e) => seek(Number(e.target.value))}
          />
        </div>
        <div className="timeline-marks">
          {/* Con una marca encima, el rótulo del extremo sobra. */}
          {!marks.some((m) => near(m.time, segment.start)) && <span style={{ left: percent(segment.start) }}>Inicio</span>}
          {!marks.some((m) => near(m.time, segment.end)) && <span style={{ left: percent(segment.end) }}>Fin</span>}
          {marks.map((m) => <button key={m.label} type="button" className={m.active ? 'active' : ''} style={{ left: percent(m.time) }} aria-label={`Ir al instante de ${m.label}`} title={`${m.label}: ${seconds(m.time - segment.start)}`} onClick={() => { video.current?.pause(); seek(m.time) }}>{m.text}</button>)}
        </div>
        <div className="player-row">
          <span className="player-clock"><output data-testid="position">{seconds(margin === 0 ? Math.max(0, position - segment.start) : position - segment.start)}</output><span className="of">de {seconds(segment.end - segment.start)}</span></span>
          <div className="transport push" role="group" aria-label="Reproducción">
            <button type="button" className="icon-only" onClick={() => { seek(from); play() }} aria-label="Reiniciar el intento" title="Reiniciar el intento (R)"><Icon name="restart" /></button>
            <button type="button" onClick={() => seek((video.current?.currentTime ?? from) - 0.5)} aria-label="Retroceder medio segundo" title="Retroceder 0,5 s (←)"><Icon name="back" /><span className="jump">0,5 s</span></button>
            <button type="button" className="icon-only" onClick={() => step(-1)} aria-label="Fotograma anterior" title="Fotograma anterior, aproximado (,)"><Icon name="frameBack" /></button>
            <button type="button" className="primary play" onClick={toggle} title={`${playing ? 'Pausar' : 'Reproducir'} (Espacio)`}><Icon name={playing ? 'pause' : 'play'} /><span className="word">{playing ? 'Pausar' : 'Reproducir'}</span></button>
            <button type="button" className="icon-only" onClick={() => step(1)} aria-label="Fotograma siguiente" title="Fotograma siguiente, aproximado (.)"><Icon name="frameForward" /></button>
            <button type="button" onClick={() => seek((video.current?.currentTime ?? from) + 0.5)} aria-label="Avanzar medio segundo" title="Avanzar 0,5 s (→)"><span className="jump">0,5 s</span><Icon name="forward" /></button>
          </div>
          <div className="transport push">
            <button type="button" aria-pressed={loop} onClick={() => setLoop(!loop)} title="Repetir en bucle (L)"><Icon name="loop" /><span className="long">Bucle</span></button>
            <label title="Velocidad (− / +)"><Icon name="speed" /><span className="sr">Velocidad</span>
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{SPEEDS.map((s) => <option key={s} value={s}>{String(s).replace('.', ',')}×</option>)}</select>
            </label>
          </div>
        </div>
        <div className="player-row secondary">
          <label title="Muestra contexto antes y después sin cambiar las marcas"><Icon name="timeline" />Margen
            <select value={margin} onChange={(e) => setMargin(Number(e.target.value))}>{MARGINS.map((m) => <option key={m} value={m}>{m === 0 ? 'Sin margen' : `±${String(m).replace('.', ',')} s`}</option>)}</select>
          </label>
          <label title="Con zoom, arrastre la imagen para moverla"><Icon name="zoom" />Zoom
            <select value={zoom} onChange={(e) => { setZoom(Number(e.target.value)); setPan({ x: 0, y: 0 }) }}>{ZOOMS.map((z) => <option key={z} value={z}>{String(z).replace('.', ',')}×</option>)}</select>
          </label>
          <span className="player-times"><span className="right">En el video: {formatTime(segment.start)} – {formatTime(segment.end)}</span></span>
          <div className="transport push">
            <button type="button" className="icon-only" aria-pressed={!muted} onClick={() => setMuted(!muted)} aria-label="Sonido" title={muted ? 'Activar el sonido' : 'Silenciar'}><Icon name={muted ? 'mute' : 'sound'} /></button>
            {onWide && <button type="button" aria-pressed={wide} onClick={onWide} title="Ocultar la lista para ampliar el video (V)"><Icon name="widen" />{wide ? 'Reducir' : 'Ampliar'}</button>}
            <button type="button" className="icon-only" onClick={toggleFullscreen} aria-label="Pantalla completa" title="Pantalla completa (F)"><Icon name="fullscreen" /></button>
          </div>
        </div>
      </div>
    </div>
  )
}
