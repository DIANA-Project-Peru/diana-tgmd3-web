import type { ReactNode } from 'react'

// Redibujo vectorial de los iconos de DIANA Annotation Tool (reproducir,
// retroceso doble, cronómetro, línea de tiempo, binoculares, bandera, subir,
// descargar, editar) y los pocos que faltaban, con el mismo trazo redondeado.
const SHAPES = {
  play: [true, <path key="a" d="M7 4.6v14.8c0 .9 1 1.5 1.8 1l11.4-7.4c.7-.5.7-1.5 0-2L8.8 3.6c-.8-.5-1.8.1-1.8 1z" />],
  pause: [true, <path key="a" d="M7 5h3v14H7zM14 5h3v14h-3z" />],
  back: [true, <path key="a" d="M11 6.5v11L3.5 12zM20 6.5v11L12.5 12z" />],
  forward: [true, <path key="a" d="M13 6.5v11l7.5-5.5zM4 6.5v11l7.5-5.5z" />],
  frameBack: [true, <path key="a" d="M17 6v12l-8-6zM6 6v12" />],
  frameForward: [true, <path key="a" d="M7 6v12l8-6zM18 6v12" />],
  restart: [false, <path key="a" d="M4 5v5h5M4.6 10a8 8 0 1 1-.4 4" />],
  loop: [false, <path key="a" d="M17 2.5 20.5 6 17 9.5M20 6H8a5 5 0 0 0-5 5M7 21.5 3.5 18 7 14.5M4 18h12a5 5 0 0 0 5-5" />],
  speed: [false, <g key="a"><circle cx="13" cy="13.5" r="7" /><path d="m13 13.5 2.6-2.6M13 6.5V3.5M11 3h4M2 10h3M1.5 13.5H4M2 17h3" /></g>],
  timeline: [false, <path key="a" d="M4 7h9M9 12h9M5 17h7M15 3v18" />],
  zoom: [false, <g key="a"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20.5 20.5-5.3-5.3M10.5 8v5M8 10.5h5" /></g>],
  search: [false, <g key="a"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20.5 20.5-5.3-5.3" /></g>],
  sound: [false, <path key="a" d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />],
  mute: [false, <path key="a" d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5" />],
  widen: [false, <path key="a" d="M3 5h18v14H3zM10 9.5 7.5 12l2.5 2.5M14 9.5l2.5 2.5-2.5 2.5" />],
  fullscreen: [false, <path key="a" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />],
  panel: [false, <path key="a" d="M3 5h18v14H3zM9 5v14" />],
  observe: [false, <g key="a"><circle cx="6.5" cy="15" r="4" /><circle cx="17.5" cy="15" r="4" /><path d="M3 13 6 6h3l1.5 8M21 13l-3-7h-3l-1.5 8M10.5 13h3" /></g>],
  flag: [false, <path key="a" d="M5 21V4M5 5c5-3 8 3 14 0v9c-6 3-9-3-14 0" />],
  edit: [false, <path key="a" d="M12 5H5v14h14v-7M10 14l.6-3L18 3.5 20.5 6 13 13.4z" />],
  folder: [false, <path key="a" d="M3 6.5h6l2 2.5h10v10H3z" />],
  download: [false, <path key="a" d="M12 4v10M8 10.5l4 4 4-4M5 19h14" />],
  check: [false, <path key="a" d="m5 12.5 4.5 4.5L19 7.5" />],
  chevron: [false, <path key="a" d="m7 9.5 5 5 5-5" />],
  lock: [false, <path key="a" d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />],
} satisfies Record<string, [boolean, ReactNode]>

export type IconName = keyof typeof SHAPES

/** Siempre decorativo: el nombre accesible lo da el botón o el texto. */
export function Icon({ name }: { name: IconName }) {
  const [solid, shape] = SHAPES[name]
  return <svg className={`icon${solid ? ' solid' : ''}`} viewBox="0 0 24 24" aria-hidden="true">{shape}</svg>
}
