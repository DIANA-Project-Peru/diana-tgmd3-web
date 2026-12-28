import type { Verification } from '../state/localFiles.ts'
import { FolderBar } from './FolderBar.tsx'

/** Estado de los archivos locales cuando todavía no permiten trabajar. */
export function VerificationNotice({ value }: { value: Verification }) {
  if (value.state === 'verified') return null
  if (value.state === 'verifying') {
    return (
      <div className="notice" role="status">
        <strong>Verificando el video en este equipo</strong>
        <progress max={1} value={value.progress} aria-label="Progreso de verificación" /> {Math.round(value.progress * 100)} %
        <p>Se compara la huella SHA-256 completa con la del caso. Solo ocurre una vez por video en cada sesión.</p>
      </div>
    )
  }
  return (
    <>
      <div className={value.state === 'missing' ? 'notice' : 'notice bad'} role={value.state === 'missing' ? undefined : 'alert'}>
        <strong>{value.state === 'missing' ? 'Faltan los archivos locales' : 'Los archivos locales no corresponden al caso'}</strong>
        <p>{value.message}</p>
      </div>
      <FolderBar />
    </>
  )
}
