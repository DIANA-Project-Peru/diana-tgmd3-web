import type { Role } from '../domain/model.ts'
import { DataTable } from './DataTable.tsx'
import { Dialog } from './Dialog.tsx'
import { SHORTCUTS } from './shortcuts.ts'

const STEPS: Record<'rater' | 'adjudicator' | 'manager', string[]> = {
  rater: [
    'Abra la carpeta con los MP4 y sus CSV. Los archivos se leen en este equipo y nunca se envían.',
    'Entre en un participante. La aplicación comprueba una vez que el video sea el registrado.',
    'Observe el intento 1 y puntúe su columna; después haga lo mismo con el intento 2. Solo se puntúa el intento que está en pantalla.',
    'Use NO cuando algo no se pueda observar e indique el motivo. No es lo mismo que 0.',
    'Cuando aparezca «Guardado», puede cerrar y seguir otro día. Al completar todo, use «Revisar y enviar».',
  ],
  adjudicator: [
    'Entre en un estudio y elija un participante listo para revisar.',
    'Abra la carpeta de videos: sin el material verificado no se pueden resolver discrepancias.',
    'Recorra la lista, observe el intento, decida y justifique. Los evaluadores aparecen como A, B y C.',
    'Cierre la revisión cuando no queden casillas por decidir ni por justificar.',
  ],
  manager: [
    'Abra el estudio desde Inicio y registre los participantes desde su carpeta local.',
    'En «Preparación», elija los intentos cuando haya repeticiones de más y registre la lateralidad que conste.',
    'Asigne los evaluadores en «Participantes» y siga su avance en «Asignaciones».',
    'Cuando terminen, un revisor resuelve las discrepancias y usted exporta desde «Resultados».',
  ],
}

export function HelpDialog({ role, onClose }: { role: Role; onClose: () => void }) {
  return (
    <Dialog title="Ayuda" onClose={onClose}>
      <ol>{STEPS[role === 'rater' || role === 'adjudicator' ? role : 'manager'].map((s) => <li key={s}>{s}</li>)}</ol>
      {role === 'rater' && <><h3>Atajos al evaluar</h3><DataTable><tbody>{SHORTCUTS.map(([k, text]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{text}</td></tr>)}</tbody></DataTable></>}
    </Dialog>
  )
}
