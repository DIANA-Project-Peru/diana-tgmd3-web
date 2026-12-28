import { useEffect, useRef, useState, type ReactNode } from 'react'

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const element = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = element.current!
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={element} className={wide ? 'wide' : ''} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <header><h2>{title}</h2><button type="button" onClick={onClose}>Cerrar</button></header>
      {children}
    </dialog>
  )
}

interface ReasonProps { title: string; description: string; confirm: string; maxLength?: number; optional?: boolean; busy?: boolean; error?: string | null; onConfirm: (reason: string) => void; onClose: () => void }

/** Pide un motivo antes de una operación con consecuencias. */
export function ReasonDialog({ title, description, confirm, maxLength = 500, optional, busy, error, onConfirm, onClose }: ReasonProps) {
  const [reason, setReason] = useState('')
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onConfirm(reason.trim()) }}>
        <p>{description}</p>
        <label className="field">Motivo{optional ? ' (opcional)' : ''}
          <textarea autoFocus required={!optional} maxLength={maxLength} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <p className="hint">No escriba nombres ni datos que identifiquen al participante.</p>
        {error && <p role="alert">{error}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancelar</button><button className="primary" disabled={busy || (!optional && !reason.trim())}>{confirm}</button></div>
      </form>
    </Dialog>
  )
}
