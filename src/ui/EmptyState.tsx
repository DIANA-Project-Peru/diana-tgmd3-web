import type { ReactNode } from 'react'

/** Pantalla sin datos: qué falta, qué hacer ahora y, si ayuda, los pasos siguientes. */
export function EmptyState({ title, children, action, steps }: { title: string; children: ReactNode; action?: ReactNode; steps?: [string, string][] }) {
  return (
    <section className="empty">
      <img src="/marca/isotipo-diana.png" alt="" />
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
      {steps && <ol>{steps.map(([name, text]) => <li key={name}><b>{name}</b>{text}</li>)}</ol>}
    </section>
  )
}
