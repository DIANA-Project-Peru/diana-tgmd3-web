import type { ReactNode } from 'react'
import type { Assignment } from '../domain/model.ts'

export type Tone = 'pending' | 'progress' | 'ok' | 'wait' | 'bad' | 'info'
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) { return <span className={`badge ${tone}`}>{children}</span> }

const STATUS: Record<Assignment['status'], [string, Tone]> = {
  assigned: ['Sin empezar', 'pending'], in_progress: ['En progreso', 'progress'], submitted: ['Enviada', 'ok'], reopened: ['Reabierta', 'wait'], withdrawn: ['Retirada', 'pending'],
}
/** Estado de una asignación, igual en todas las pantallas. */
export function StatusBadge({ status, suffix = '' }: { status: Assignment['status']; suffix?: string }) {
  const [label, tone] = STATUS[status]
  return <Badge tone={tone}>{label}{suffix}</Badge>
}
