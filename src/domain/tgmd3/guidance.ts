// Neutral textual guidance per TGMD-3 criterion ("Capa B").
//
// - The official criterion text in catalog.ts (`es_text`) always prevails and
//   always stays visible. This guidance only explains what to look at; it never
//   changes, adds or relaxes a scoring condition and never suggests a score.
// - Derived from the audit doc 02 §3 (Criterion Guidance Library), adapted to
//   neutral Spanish. Removed on purpose: media references, laterality
//   procedures, numeric thresholds not present in the criterion, and any
//   statement about decisions or scores.
// - Status: proposed, not formally validated.

import type { CriterionId, SkillId } from './types.ts'

export const GUIDANCE_VERSION = 'tgmd3-guide-es-prop.1'

export interface CriterionGuidance {
  criterion_id: CriterionId
  /** What to look at, one line. */
  focus: string
  explanation: string
  /** Concrete observable cues (1-4). */
  observe: string[]
  /** Movement phase where the behaviour is visible. */
  phase: string
  /** Common confusions with other criteria or skills (0-3). */
  confusions: string[]
  status: 'proposed'
}

type Seed = Omit<CriterionGuidance, 'criterion_id' | 'status'>

const SEEDS: Record<string, Seed> = {
  // ------------------------------------------------------------------ Run
  run__c1: {
    focus: 'Brazos en cada zancada: oposición a las piernas y codos flexionados.',
    explanation: 'Cuando avanza una pierna, avanza el brazo del lado contrario. El criterio incluye dos condiciones: la oposición y los codos flexionados.',
    observe: ['Qué brazo avanza junto con cada pierna', 'Si los codos van flexionados durante el movimiento'],
    phase: 'Ejecución, a lo largo de varias zancadas',
    confusions: ['La oposición de brazos de la carrera es distinta del balanceo hacia adelante de ambos brazos descrito en el galope (galope, criterio 1)'],
  },
  run__c2: {
    focus: 'Pies a mitad de la zancada: breve instante con ambos pies en el aire.',
    explanation: 'En la carrera hay un momento breve en que ningún pie toca la superficie. Al ser breve, puede ser difícil de percibir a velocidad normal; los controles de reproducción lenta o paso a paso ayudan a revisarlo.',
    observe: ['Un instante entre apoyos en que ambos pies están sin contacto con la superficie'],
    phase: 'Ejecución, entre un apoyo y el siguiente',
    confusions: ['Un trote rápido puede parecer carrera sin mostrar esa fase sin contacto'],
  },
  run__c3: {
    focus: 'Pies al contactar el suelo: apoyo estrecho, con talón o punta, no con el pie plano.',
    explanation: 'Los pies caen cerca de una línea imaginaria bajo el cuerpo y el contacto se hace con el talón o la punta, no con toda la planta a la vez.',
    observe: ['Separación lateral entre un apoyo y el siguiente', 'Qué parte del pie toca primero la superficie'],
    phase: 'Contacto de cada pie con la superficie',
    confusions: ['La anchura del apoyo es difícil de apreciar desde una vista exclusivamente lateral'],
  },
  run__c4: {
    focus: 'Pierna sin apoyo en la recuperación: flexión aproximada de 90 grados, pie cerca de los glúteos.',
    explanation: 'Tras el impulso, la pierna que no está en apoyo se flexiona y el pie sube hacia los glúteos. El criterio dice "aproximadamente 90 grados": no fija un ángulo exacto.',
    observe: ['Flexión de la rodilla de la pierna que no está en apoyo', 'Cercanía del pie a los glúteos'],
    phase: 'Recuperación de la pierna, después del impulso',
    confusions: [],
  },
  // ------------------------------------------------------------------ Gallop
  gallop__c1: {
    focus: 'Brazos durante el galope: flexionados y balanceándose hacia adelante.',
    explanation: 'Los brazos van doblados y se mueven hacia adelante durante el desplazamiento.',
    observe: ['Si los brazos están flexionados', 'Si el balanceo de los brazos es hacia adelante'],
    phase: 'Ejecución, durante los ciclos de galope',
    confusions: ['No es la oposición brazo-pierna de la carrera (carrera, criterio 1)'],
  },
  gallop__c2: {
    focus: 'Pies al aterrizar el pie de atrás: al lado o ligeramente detrás del pie guía, nunca delante.',
    explanation: 'Un pie lidera siempre (pie guía) y da el paso hacia adelante; el pie de atrás lo alcanza y aterriza a su lado o ligeramente detrás, sin adelantarlo.',
    observe: ['Paso hacia adelante con el pie guía', 'Dónde aterriza el pie de atrás respecto al pie guía'],
    phase: 'Aterrizaje del pie de atrás en cada ciclo',
    confusions: ['En el skip los pies alternan el liderazgo; en el galope el mismo pie guía', 'En la carrera el pie de atrás pasa por delante del otro'],
  },
  gallop__c3: {
    focus: 'Pies entre pasos: breve instante con ambos pies despegados de la superficie.',
    explanation: 'En cada ciclo hay una fase breve sin contacto con la superficie. Los controles de reproducción lenta o paso a paso ayudan a revisarla.',
    observe: ['Un instante en que ambos pies han dejado la superficie'],
    phase: 'Ejecución, entre el paso del pie guía y el del pie de atrás',
    confusions: ['Es una fase similar a la de la carrera (carrera, criterio 2), pero dentro del ciclo de galope'],
  },
  gallop__c4: {
    focus: 'Ritmo: patrón rítmico durante cuatro galopes consecutivos.',
    explanation: 'Se observa la secuencia completa: cuatro galopes seguidos manteniendo un patrón rítmico. Requiere observar el movimiento continuo, no un instante aislado.',
    observe: ['Número de galopes consecutivos', 'Si el patrón se mantiene regular a lo largo de esos galopes'],
    phase: 'Secuencia completa de galopes',
    confusions: ['Contar ciclos incompletos como galopes'],
  },
  // ------------------------------------------------------------------ Hop
  hop__c1: {
    focus: 'Pierna que no salta: se balancea hacia adelante de forma pendular para producir fuerza.',
    explanation: 'La pierna libre oscila hacia adelante, como un péndulo, acompañando el impulso del salto.',
    observe: ['Movimiento de la pierna libre hacia adelante', 'Carácter pendular del balanceo'],
    phase: 'Impulso y despegue de cada salto',
    confusions: ['Es una conducta distinta de la posición del pie libre detrás de la pierna de apoyo (salto en un pie, criterio 2)', 'Este criterio pertenece al salto en un pie, no al skip'],
  },
  hop__c2: {
    focus: 'Pie de la pierna que no salta: permanece detrás de la pierna que salta, sin cruzar por delante.',
    explanation: 'El pie libre se mantiene por detrás de la pierna de apoyo y no cruza por delante de ella.',
    observe: ['Posición del pie libre respecto a la pierna de apoyo, hacia adelante o hacia atrás'],
    phase: 'Durante toda la secuencia de saltos',
    confusions: ['Es una conducta distinta del balanceo pendular de la pierna libre (salto en un pie, criterio 1)'],
  },
  hop__c3: {
    focus: 'Brazos: flexionados y balanceándose hacia adelante para producir fuerza.',
    explanation: 'Los brazos, doblados, se mueven hacia adelante acompañando el impulso.',
    observe: ['Si los brazos están flexionados', 'Si el balanceo de los brazos es hacia adelante'],
    phase: 'Impulso y despegue de cada salto',
    confusions: ['Cualquier movimiento de brazos no equivale a la flexión con balanceo hacia adelante descrita'],
  },
  hop__c4: {
    focus: 'Conteo: cuatro saltos consecutivos sobre el pie preferido antes de detenerse.',
    explanation: 'Se observa la secuencia completa de saltos, todos sobre el pie preferido, seguidos y antes de detenerse. Requiere observar el movimiento continuo.',
    observe: ['Número de saltos consecutivos', 'Pie sobre el que se realizan los saltos', 'Momento en que se detiene'],
    phase: 'Secuencia completa de saltos',
    confusions: [],
  },
  // ------------------------------------------------------------------ Skip
  skip__c1: {
    focus: 'Pies en cada ciclo: paso hacia adelante seguido de un salto sobre el mismo pie.',
    explanation: 'Cada ciclo es un "paso-salto" con el mismo pie.',
    observe: ['Paso hacia adelante', 'Salto posterior sobre el mismo pie que dio el paso'],
    phase: 'Cada ciclo de paso y salto',
    confusions: ['En el galope un mismo pie guía siempre; no hay salto sobre el mismo pie', 'Los criterios de la pierna libre pertenecen al salto en un pie, no al skip'],
  },
  skip__c2: {
    focus: 'Brazos en cada ciclo: flexionados y en oposición a las piernas para producir fuerza.',
    explanation: 'Los brazos, doblados, se mueven en oposición a las piernas.',
    observe: ['Si los brazos están flexionados', 'Qué brazo avanza junto con cada pierna'],
    phase: 'Ejecución, a lo largo de los ciclos',
    confusions: ['Es una condición parecida a la de la carrera (carrera, criterio 1), aplicada al skip'],
  },
  skip__c3: {
    focus: 'Ritmo: cuatro skips continuos, rítmicos y alternados.',
    explanation: 'Se observa la secuencia completa: cuatro skips seguidos, con ritmo y alternando el pie. Requiere observar el movimiento continuo.',
    observe: ['Número de skips continuos', 'Si los pies alternan entre ciclos', 'Si el ritmo se mantiene'],
    phase: 'Secuencia completa de skips',
    confusions: ['Ciclos que no alternan el pie no corresponden a skips alternados'],
  },
  // ------------------------------------------------------------------ Horizontal jump
  horizontal_jump__c1: {
    focus: 'Preparación antes del despegue: ambas rodillas flexionadas y brazos extendidos detrás de la espalda.',
    explanation: 'Antes de saltar, se agacha flexionando las rodillas y lleva los brazos estirados hacia atrás. El criterio incluye ambas condiciones.',
    observe: ['Flexión de ambas rodillas', 'Brazos extendidos por detrás de la espalda'],
    phase: 'Preparación, antes del despegue',
    confusions: [],
  },
  horizontal_jump__c2: {
    focus: 'Brazos en el despegue: extensión enérgica hacia adelante y arriba, por encima de la cabeza.',
    explanation: 'Los brazos suben con fuerza hacia adelante y hacia arriba hasta llegar por encima de la cabeza.',
    observe: ['Dirección del movimiento de los brazos', 'Si los brazos llegan por encima de la cabeza'],
    phase: 'Despegue',
    confusions: ['Un balanceo que no llega por encima de la cabeza no corresponde a la condición descrita'],
  },
  horizontal_jump__c3: {
    focus: 'Pies en el despegue y en el aterrizaje: ambos pies juntos en los dos momentos.',
    explanation: 'Sale con los dos pies a la vez y aterriza con los dos pies a la vez. El criterio abarca los dos momentos.',
    observe: ['Si ambos pies despegan juntos', 'Si ambos pies aterrizan juntos'],
    phase: 'Despegue y aterrizaje',
    confusions: [],
  },
  horizontal_jump__c4: {
    focus: 'Brazos en el aterrizaje: ambos brazos llevados con fuerza hacia abajo.',
    explanation: 'Al aterrizar, los dos brazos bajan con fuerza.',
    observe: ['Movimiento de ambos brazos hacia abajo durante el aterrizaje'],
    phase: 'Aterrizaje',
    confusions: ['Es distinto del movimiento de brazos del despegue (salto horizontal, criterio 2)'],
  },
  // ------------------------------------------------------------------ Slide
  slide__c1: {
    focus: 'Tronco: de lado, con los hombros alineados con la línea del suelo.',
    explanation: 'Se desplaza de costado, con los hombros en la dirección de la línea del suelo. Según el criterio, se considera solo el lado preferido.',
    observe: ['Orientación del cuerpo respecto a la línea del suelo', 'Alineación de los hombros con la línea'],
    phase: 'Desplazamiento hacia el lado preferido',
    confusions: [],
  },
  slide__c2: {
    focus: 'Pies: paso lateral con el pie guía, deslizamiento del pie de arrastre y breve fase con ambos pies fuera de la superficie.',
    explanation: 'Paso al costado con el pie guía y luego el pie de arrastre se acerca deslizándose, con un breve instante en que ambos pies dejan la superficie. Según el criterio, se considera solo el lado preferido.',
    observe: ['Paso lateral con el pie guía', 'Deslizamiento del pie de arrastre', 'Instante en que ambos pies están fuera de la superficie'],
    phase: 'Cada ciclo del desplazamiento hacia el lado preferido',
    confusions: ['El criterio describe una fase en que ambos pies dejan la superficie, no un apoyo de ambos pies'],
  },
  slide__c3: {
    focus: 'Conteo: cuatro deslizamientos continuos hacia el lado preferido.',
    explanation: 'Se observa la secuencia de deslizamientos hacia el lado preferido, seguidos. Requiere observar el movimiento continuo.',
    observe: ['Número de deslizamientos continuos hacia el lado preferido'],
    phase: 'Secuencia de deslizamientos hacia el lado preferido',
    confusions: ['Los deslizamientos hacia el lado no preferido corresponden al criterio 4'],
  },
  slide__c4: {
    focus: 'Conteo: cuatro deslizamientos continuos hacia el lado no preferido.',
    explanation: 'Se observa la secuencia de deslizamientos hacia el lado no preferido, seguidos. Requiere observar el movimiento continuo.',
    observe: ['Número de deslizamientos continuos hacia el lado no preferido'],
    phase: 'Secuencia de deslizamientos hacia el lado no preferido',
    confusions: ['Los deslizamientos hacia el lado preferido corresponden al criterio 3'],
  },
  // ------------------------------------------------------------------ Two-hand strike
  strike_two_hands__c1: {
    focus: 'Manos en el agarre: la mano preferida por encima de la mano no preferida.',
    explanation: 'Se observa cómo quedan las manos sobre el bate: cuál está arriba y cuál abajo.',
    observe: ['Posición relativa de las dos manos en el bate'],
    phase: 'Preparación, al agarrar el bate',
    confusions: [],
  },
  strike_two_hands__c2: {
    focus: 'Tronco en la preparación: cadera y hombro del lado no preferido orientados directamente hacia adelante.',
    explanation: 'El costado del lado no preferido mira hacia adelante, en la dirección en la que se golpeará.',
    observe: ['Orientación de la cadera del lado no preferido', 'Orientación del hombro del lado no preferido'],
    phase: 'Preparación, antes del swing',
    confusions: [],
  },
  strike_two_hands__c3: {
    focus: 'Tronco durante el swing: la cadera y el hombro rotan y desrotan.',
    explanation: 'El tronco gira para golpear y luego vuelve a girar en sentido contrario. Requiere observar el swing completo.',
    observe: ['Rotación de cadera y hombro durante el swing', 'Desrotación posterior'],
    phase: 'Swing',
    confusions: ['Un golpe realizado solo con los brazos, sin giro del tronco, no muestra esta rotación'],
  },
  strike_two_hands__c4: {
    focus: 'Pies: paso con el pie no preferido.',
    explanation: 'Durante el golpe, da un paso con el pie del lado no preferido.',
    observe: ['Qué pie realiza el paso'],
    phase: 'Swing',
    confusions: [],
  },
  strike_two_hands__c5: {
    focus: 'Pelota después del golpe: sale recta hacia adelante.',
    explanation: 'Se observa el resultado: la pelota es golpeada y sale recta hacia adelante. Requiere ver la trayectoria tras el contacto.',
    observe: ['Contacto del bate con la pelota', 'Dirección de la trayectoria de la pelota'],
    phase: 'Contacto y trayectoria posterior de la pelota',
    confusions: ['El contacto con la pelota no es lo mismo que la dirección de su trayectoria', 'La calidad del giro del tronco corresponde al criterio 3, no a este'],
  },
  // ------------------------------------------------------------------ One-hand forehand strike
  strike_one_hand__c1: {
    focus: 'Paleta al botar la pelota: lleva la paleta hacia atrás (backswing).',
    explanation: 'La preparación del golpe, con la paleta hacia atrás, coincide con el bote de la pelota.',
    observe: ['Momento del bote de la pelota', 'Movimiento de la paleta hacia atrás en ese momento'],
    phase: 'Bote de la pelota y preparación del golpe',
    confusions: [],
  },
  strike_one_hand__c2: {
    focus: 'Pies en el golpe: paso con el pie no preferido.',
    explanation: 'El criterio describe un paso: se observa si el pie no preferido se desplaza dando un paso.',
    observe: ['Qué pie realiza el paso', 'Si hay desplazamiento del pie (paso)'],
    phase: 'Golpe',
    confusions: ['Un traslado del peso del cuerpo no es lo mismo que un paso'],
  },
  strike_one_hand__c3: {
    focus: 'Pelota en el golpe: es golpeada en dirección a la pared.',
    explanation: 'Se observa el resultado: la pelota es golpeada y se dirige hacia la pared.',
    observe: ['Contacto de la paleta con la pelota', 'Dirección de la pelota tras el golpe'],
    phase: 'Contacto y trayectoria posterior de la pelota',
    confusions: ['El contacto con la pelota no es lo mismo que su dirección hacia la pared'],
  },
  strike_one_hand__c4: {
    focus: 'Paleta al final: continúa su recorrido hacia el hombro no preferido.',
    explanation: 'Después del golpe, la paleta sigue su recorrido hacia el hombro del lado no preferido.',
    observe: ['Trayectoria de la paleta después del contacto', 'Hacia qué hombro termina el recorrido'],
    phase: 'Seguimiento, después del golpe',
    confusions: [],
  },
  // ------------------------------------------------------------------ One-hand stationary dribble
  dribble_one_hand__c1: {
    focus: 'Mano en el contacto: una mano, aproximadamente a la altura de la cintura.',
    explanation: 'Bota la pelota con una mano, contactándola cerca de la cintura. El criterio dice "aproximadamente": no fija una altura exacta.',
    observe: ['Si el contacto es con una sola mano', 'Altura del contacto respecto a la cintura'],
    phase: 'Contacto de la mano con la pelota en cada bote',
    confusions: [],
  },
  dribble_one_hand__c2: {
    focus: 'Dedos en el contacto: empuja con las yemas de los dedos, no palmotea.',
    explanation: 'La pelota es empujada con las yemas de los dedos, sin golpearla con la palma. A distancia puede ser difícil de apreciar; los controles de reproducción lenta o paso a paso ayudan a revisarlo.',
    observe: ['Parte de la mano que contacta la pelota', 'Si el contacto es un empuje o una palmada'],
    phase: 'Contacto de la mano con la pelota en cada bote',
    confusions: [],
  },
  dribble_one_hand__c3: {
    focus: 'Conteo: al menos cuatro botes consecutivos con control, sin mover los pies para recuperarla.',
    explanation: 'Se observa la secuencia completa de botes: control de la pelota durante al menos cuatro botes seguidos sin desplazar los pies para recuperarla. Requiere observar el movimiento continuo.',
    observe: ['Número de botes consecutivos', 'Si los pies se desplazan para recuperar la pelota'],
    phase: 'Secuencia completa de botes',
    confusions: [],
  },
  // ------------------------------------------------------------------ Two-hand catch
  catch_two_hands__c1: {
    focus: 'Manos antes de la llegada: delante del cuerpo con los codos flexionados.',
    explanation: 'Se prepara con las manos al frente y los codos doblados antes de que llegue la pelota.',
    observe: ['Posición de las manos respecto al cuerpo', 'Flexión de los codos'],
    phase: 'Preparación, antes de la llegada de la pelota',
    confusions: ['La posición previa es distinta de la extensión de los brazos al llegar la pelota (recepción, criterio 2)'],
  },
  catch_two_hands__c2: {
    focus: 'Brazos a la llegada: se extienden para alcanzar la pelota.',
    explanation: 'Cuando la pelota llega, los brazos se extienden para ir a buscarla.',
    observe: ['Extensión de los brazos hacia la pelota en el momento de su llegada'],
    phase: 'Llegada de la pelota',
    confusions: ['Es distinto de la posición de preparación con codos flexionados (recepción, criterio 1)'],
  },
  catch_two_hands__c3: {
    focus: 'Recepción: la pelota es atrapada solo con las manos.',
    explanation: 'Se observa con qué se atrapa la pelota: si queda sujeta únicamente con las manos o si se apoya en el pecho, los brazos u otra parte del cuerpo.',
    observe: ['Partes del cuerpo que intervienen en la recepción'],
    phase: 'Recepción',
    confusions: [],
  },
  // ------------------------------------------------------------------ Kick
  kick__c1: {
    focus: 'Carrera de aproximación: rápida y continua hacia la pelota.',
    explanation: 'Llega a la pelota corriendo de forma rápida y sin detenerse. Requiere observar la aproximación completa.',
    observe: ['Velocidad de la aproximación', 'Si la aproximación es continua, sin detenciones'],
    phase: 'Aproximación a la pelota',
    confusions: ['Una aproximación controlada o pausada no equivale a una aproximación rápida y continua'],
  },
  kick__c2: {
    focus: 'Último paso antes del contacto: zancada alargada o salto.',
    explanation: 'Justo antes de patear, el último paso es una zancada más larga o un salto.',
    observe: ['Longitud del último paso', 'Presencia de un salto justo antes del contacto'],
    phase: 'Final de la aproximación, justo antes del contacto',
    confusions: [],
  },
  kick__c3: {
    focus: 'Pie que no patea en el contacto: colocado cerca de la pelota.',
    explanation: 'El pie de apoyo queda cerca de la pelota en el momento de la patada. El criterio dice "cerca": no fija una distancia exacta.',
    observe: ['Posición del pie que no patea respecto a la pelota'],
    phase: 'Contacto con la pelota',
    confusions: [],
  },
  kick__c4: {
    focus: 'Pie en el contacto: empeine o interior del pie preferido, no la punta.',
    explanation: 'Se observa qué parte del pie preferido contacta la pelota. El instante de contacto es breve; los controles de reproducción paso a paso ayudan a revisarlo.',
    observe: ['Parte del pie que contacta la pelota', 'Pie que realiza la patada'],
    phase: 'Contacto con la pelota',
    confusions: [],
  },
  // ------------------------------------------------------------------ Overhand throw
  overhand_throw__c1: {
    focus: 'Brazo al inicio del armado: movimiento descendente de la mano y el brazo.',
    explanation: 'El armado (windup) comienza con la mano y el brazo moviéndose hacia abajo.',
    observe: ['Dirección inicial del movimiento de la mano y el brazo al empezar el armado'],
    phase: 'Inicio del armado',
    confusions: ['El inicio descendente del armado es distinto de la rotación de cadera y hombro (lanzamiento por encima del hombro, criterio 2)'],
  },
  overhand_throw__c2: {
    focus: 'Tronco en el armado: rota hasta que el lado que no lanza queda frente a la pared.',
    explanation: 'La cadera y el hombro rotan hasta que el costado que no lanza queda de frente a la pared.',
    observe: ['Rotación de cadera y hombro', 'Orientación del lado que no lanza respecto a la pared'],
    phase: 'Armado',
    confusions: ['La orientación descrita es respecto a la pared, no respecto a otro objetivo'],
  },
  overhand_throw__c3: {
    focus: 'Pies en el lanzamiento: paso hacia la pared con el pie opuesto a la mano que lanza.',
    explanation: 'Da un paso en dirección a la pared con el pie del lado contrario a la mano que lanza.',
    observe: ['Qué pie realiza el paso', 'Dirección del paso respecto a la pared'],
    phase: 'Lanzamiento',
    confusions: [],
  },
  overhand_throw__c4: {
    focus: 'Mano tras soltar: cruza el cuerpo hacia la cadera del lado que no lanza.',
    explanation: 'Después de soltar la pelota, la mano que lanza continúa su recorrido cruzando el cuerpo hacia la cadera del otro lado.',
    observe: ['Trayectoria de la mano después de soltar la pelota', 'Hacia qué cadera termina el recorrido'],
    phase: 'Seguimiento, después de soltar la pelota',
    confusions: [],
  },
  // ------------------------------------------------------------------ Underhand throw
  underhand_throw__c1: {
    focus: 'Mano preferida en el armado: se balancea hacia abajo y hacia atrás, por detrás del tronco.',
    explanation: 'La mano preferida baja y va hacia atrás hasta llegar por detrás del tronco.',
    observe: ['Dirección del balanceo de la mano preferida', 'Si la mano llega por detrás del tronco'],
    phase: 'Armado',
    confusions: ['Un armado corto que no llega por detrás del tronco no corresponde a la condición descrita'],
  },
  underhand_throw__c2: {
    focus: 'Pies en el lanzamiento: paso hacia adelante con el pie opuesto a la mano que lanza.',
    explanation: 'El criterio describe un paso hacia adelante con el pie del lado contrario a la mano que lanza.',
    observe: ['Qué pie realiza el paso', 'Si hay desplazamiento del pie hacia adelante (paso)'],
    phase: 'Lanzamiento',
    confusions: ['Un traslado del peso del cuerpo no es lo mismo que un paso'],
  },
  underhand_throw__c3: {
    focus: 'Pelota: lanzada hacia adelante, golpea la pared sin botar antes.',
    explanation: 'Se observa el resultado: la pelota llega a la pared por el aire, sin botar antes. Requiere ver la trayectoria hasta la pared.',
    observe: ['Dirección del lanzamiento', 'Si la pelota bota antes de llegar a la pared', 'Si la pelota golpea la pared'],
    phase: 'Trayectoria de la pelota hasta la pared',
    confusions: [],
  },
  underhand_throw__c4: {
    focus: 'Mano tras soltar: continúa al menos hasta la altura del pecho.',
    explanation: 'Después de soltar la pelota, la mano sigue su recorrido hacia arriba al menos hasta la altura del pecho.',
    observe: ['Trayectoria de la mano después de soltar la pelota', 'Altura que alcanza la mano respecto al pecho'],
    phase: 'Seguimiento, después de soltar la pelota',
    confusions: [],
  },
}

export const GUIDANCE: Record<string, CriterionGuidance> = Object.fromEntries(
  Object.entries(SEEDS).map(([id, seed]) => [
    id,
    { criterion_id: id as CriterionId, ...seed, status: 'proposed' as const },
  ]),
)

export function guidanceFor(criterionId: string): CriterionGuidance | undefined {
  return Object.hasOwn(GUIDANCE, criterionId) ? GUIDANCE[criterionId] : undefined
}

/** Skill-level neutral notes (only where doc 02 provides them). */
export const SKILL_GUIDANCE_NOTES: Partial<Record<SkillId, string>> = {
  slide:
    'Un trial comprende la ida y el regreso deslizándose al punto de partida; ida y vuelta forman un solo trial, no dos.',
  catch_two_hands:
    'Solo cuentan como trial los lanzamientos que llegan cerca del pecho del niño; un lanzamiento que no llega cerca del pecho no es un trial.',
}
