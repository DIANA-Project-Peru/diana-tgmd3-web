import type { ReactNode } from 'react'

/** Tabla en tarjeta, con desplazamiento propio en pantallas estrechas. */
export function DataTable({ children, compact }: { children: ReactNode; compact?: boolean }) {
  return <div className={`table-card${compact ? ' compact' : ''}`}><table className="data">{children}</table></div>
}
