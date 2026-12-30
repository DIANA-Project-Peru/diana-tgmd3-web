import type { Role } from '../domain/model.ts'
import { DataTable } from './DataTable.tsx'
import { Dialog } from './Dialog.tsx'
import { SHORTCUTS } from './shortcuts.ts'

const STEPS: Record<'rater' | 'adjudicator' | 'manager', string[]> = {
  rater: [
    'La primera vez, en «Archivos de evaluación», vincule su cuenta de Google y elija una carpeta de este equipo (por ejemplo, Documentos/DIANA). Use Chrome o Edge.',
    'Descargue solo los participantes con los que va a trabajar, por ejemplo los próximos cinco. Cada archivo se comprueba con su huella antes de darlo por listo.',
    'Entre en un participante. Observe el intento 1 y puntúe su columna; después haga lo mismo con el intento 2. Solo se puntúa el intento que está en pantalla.',
    'Use NO cuando algo no se pueda observar e indique el motivo. No es lo mismo que 0.',
    'Cuando aparezca «Guardado», puede cerrar y seguir otro día. Al completar todo, use «Revisar y enviar».',
    'Si el administrador lo autoriza, verá un aviso para liberar espacio: la aplicación comprueba cada archivo antes de borrarlo y nunca borra nada sin su confirmación.',
  ],
  adjudicator: [
    'En «Revisiones» verá cada participante con su modalidad: individual (una sola evaluación prevista) o concordancia (dos o tres evaluaciones).',
    'Descargue solo los videos que va a revisar. Sin el material verificado no se pueden cambiar decisiones.',
    'Concordancia: recorra las discrepancias, observe, decida y justifique. Los evaluadores aparecen como A, B y C.',
    'Individual: apruebe la evaluación, solicite correcciones o revise decisiones con su justificación. La evaluación original no cambia y no es una concordancia.',
    'Cierre la revisión cuando no quede nada por decidir ni por justificar.',
  ],
  manager: [
    'Abra el estudio desde Inicio. Prepare antes los videos y sus CSV en Phantom y sincronícelos con Google Drive (docs/30); después regístrelos desde «Participantes» > «Registrar desde el catálogo de materiales», o desde una carpeta local.',
    'En «Preparación», elija los intentos cuando haya repeticiones de más y registre la lateralidad que conste.',
    'En «Lotes», cree la entrega y use «Distribuir»: previsualice el reparto antes de confirmarlo.',
    'En «Distribución», use «Actualizar accesos» y comparta el enlace personal de cada evaluador. Siga ahí el avance y autorice la liberación de espacio cuando todo esté enviado.',
    'Un revisor resuelve las revisiones individuales y las discrepancias; usted exporta desde «Resultados».',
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
