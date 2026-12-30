import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * Tabla en tarjeta, con desplazamiento propio en pantallas estrechas. Cuando
 * su contenido no cabe y se desplaza, se puede enfocar para recorrerla con el
 * teclado (WCAG 2.1.1); si cabe, no añade una parada de tabulación inútil.
 */
export function DataTable({ children, compact, label }: { children: ReactNode; compact?: boolean; label?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const element = box.current!
    const measure = () => setScrolls(element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1)
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={box} className={`table-card${compact ? ' compact' : ''}`} {...(scrolls ? { tabIndex: 0, role: 'region', 'aria-label': label ?? 'Tabla desplazable' } : {})}>
      <table className="data">{children}</table>
    </div>
  )
}
