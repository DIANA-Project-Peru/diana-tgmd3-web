export const SHORTCUTS: [string, string][] = [
  ['Espacio', 'Reproducir o pausar'],
  ['← / →', 'Retroceder o avanzar 0,5 s'],
  [', / .  (o Mayús + ← / →)', 'Fotograma anterior o siguiente (aproximado)'],
  ['R', 'Reiniciar el intento'],
  ['L', 'Activar o desactivar el bucle'],
  ['− / +', 'Reducir o aumentar la velocidad'],
  ['V', 'Ampliar el video, ocultando la lista'],
  ['F', 'Pantalla completa'],
  ['A / D', 'Intento 1 / Intento 2'],
  ['↑ / ↓', 'Criterio anterior o siguiente'],
  ['1 / 0', 'Cumple / No cumple, y pasa al criterio siguiente'],
  ['N', 'No observable: pide el motivo'],
  ['Retroceso', 'Borrar la decisión'],
  ['M', 'Marcar el instante actual como evidencia'],
  ['H', 'Mostrar u ocultar «Qué observar»'],
  ['Re Pág / Av Pág', 'Habilidad anterior o siguiente'],
  ['?', 'Ver estos atajos'],
]

/** Los atajos no actúan mientras se escribe, con un diálogo abierto o con Ctrl/Alt/Meta. */
export function ignoresShortcut(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing || document.querySelector('dialog[open]')) return true
  const target = e.target
  if (!(target instanceof HTMLElement)) return false
  if (target.closest('textarea, select, [contenteditable="true"]')) return true
  const input = target.closest('input')
  if (input) return input.type !== 'checkbox' && input.type !== 'range' ? true : ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'PageUp', 'PageDown'].includes(e.key)
  // En un botón, Espacio e Intro ya tienen su función propia.
  return Boolean(target.closest('button, a, summary')) && (e.key === ' ' || e.key === 'Enter')
}
