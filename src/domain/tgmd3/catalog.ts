// TGMD-3 criterion catalog, derived from the TGMD-3 Examiner Record Form
// (ERF, © 2019 PRO-ED), Section 6 "Record of Item Performance", pp. 2-4.
//
// - The ERF is the only source of truth. DIANA training slides are NOT a source.
// - `es_text` is a faithful Spanish formulation drafted by the project (not a
//   verbatim transcription of the licensed English text). Every scoring
//   condition of the ERF criterion is preserved, including references to the
//   preferred / non-preferred side. Status: proposed, not formally validated.
// - `official_text_en` is intentionally left undefined; the team may load it
//   from its licensed copy.
// - IDs are stable across catalog versions; a wording change bumps
//   CATALOG_VERSION, a structural change requires a new major version.

import type { CriterionId, SkillId, SlotKey, Subtest, TrialKey } from './types.ts'
import { TRIAL_KEYS } from './types.ts'

export const CATALOG_VERSION = 'tgmd3-erf2019-es-prop.1'

export type TranslationStatus = 'proposed' | 'validated'

export interface CatalogCriterion {
  id: CriterionId
  skill: SkillId
  number: number
  es_text: string
  /** Conditions that must all be present for a "1"; mirrors es_text, used for review and help. */
  key_conditions: string[]
  translation_status: TranslationStatus
  source_ref: string
  official_text_en?: string
}

export interface CatalogSkill {
  id: SkillId
  subtest: Subtest
  /** Position within its subtest on the ERF (1-based). */
  erf_order: number
  name_es: string
  name_en: string
  source_page: number
  /** What one trial comprises according to the ERF Directions (neutral wording). */
  trial_note_es: string
  criteria: CatalogCriterion[]
}

export interface Catalog {
  version: string
  skills: CatalogSkill[]
}

type CriterionSeed = { es: string; conditions: string[] }

function skill(
  id: SkillId,
  subtest: Subtest,
  erfOrder: number,
  nameEs: string,
  nameEn: string,
  page: number,
  trialNote: string,
  seeds: CriterionSeed[],
): CatalogSkill {
  return {
    id,
    subtest,
    erf_order: erfOrder,
    name_es: nameEs,
    name_en: nameEn,
    source_page: page,
    trial_note_es: trialNote,
    criteria: seeds.map((seed, index) => ({
      id: `${id}__c${index + 1}` as CriterionId,
      skill: id,
      number: index + 1,
      es_text: seed.es,
      key_conditions: seed.conditions,
      translation_status: 'proposed',
      source_ref: `ERF p. ${page}, ${nameEn}, criterio ${index + 1}`,
    })),
  }
}

const SKILLS_V1: CatalogSkill[] = [
  // ------------------------------------------------------------- Locomotor (ERF p. 2)
  skill('run', 'locomotor', 1, 'Carrera', 'Run', 2,
    'Un trial es un recorrido corriendo rápido de un cono al otro.', [
      { es: 'Los brazos se mueven en oposición a las piernas, con los codos flexionados.',
        conditions: ['brazos en oposición a las piernas', 'codos flexionados'] },
      { es: 'Hay un breve período en el que ambos pies están sin contacto con la superficie.',
        conditions: ['breve fase en que ambos pies están en el aire'] },
      { es: 'Apoyo estrecho de los pies, aterrizando sobre el talón o la punta (no con el pie plano).',
        conditions: ['apoyo estrecho', 'contacto con talón o punta', 'no con el pie plano'] },
      { es: 'La pierna que no está en apoyo se flexiona aproximadamente 90 grados, de modo que el pie queda cerca de los glúteos.',
        conditions: ['pierna sin apoyo flexionada aprox. 90°', 'pie cerca de los glúteos'] },
    ]),
  skill('gallop', 'locomotor', 2, 'Galope', 'Gallop', 2,
    'Un trial es un recorrido galopando de un cono al otro, hasta detenerse.', [
      { es: 'Los brazos están flexionados y se balancean hacia adelante.',
        conditions: ['brazos flexionados', 'balanceo hacia adelante'] },
      { es: 'Paso hacia adelante con el pie guía, seguido de un paso del pie de atrás que aterriza al lado o ligeramente detrás del pie guía (no delante del pie guía).',
        conditions: ['paso adelante con el pie guía', 'el pie de atrás aterriza al lado o ligeramente detrás del pie guía', 'el pie de atrás no aterriza delante del pie guía'] },
      { es: 'Hay un breve período en el que ambos pies se despegan de la superficie.',
        conditions: ['breve fase en que ambos pies dejan la superficie'] },
      { es: 'Mantiene un patrón rítmico durante cuatro galopes consecutivos.',
        conditions: ['patrón rítmico', 'cuatro galopes consecutivos'] },
    ]),
  skill('hop', 'locomotor', 3, 'Salto en un pie', 'Hop', 2,
    'Un trial es la secuencia completa de saltos sobre el pie preferido (instrucción: saltar cuatro veces). Las cuatro repeticiones forman un solo trial.', [
      { es: 'La pierna que no salta se balancea hacia adelante de forma pendular para producir fuerza.',
        conditions: ['pierna libre se balancea hacia adelante', 'movimiento pendular', 'para producir fuerza'] },
      { es: 'El pie de la pierna que no salta permanece detrás de la pierna que salta (no cruza por delante de ella).',
        conditions: ['pie de la pierna libre detrás de la pierna de apoyo', 'no cruza por delante'] },
      { es: 'Los brazos se flexionan y se balancean hacia adelante para producir fuerza.',
        conditions: ['brazos flexionados', 'balanceo hacia adelante', 'para producir fuerza'] },
      { es: 'Salta cuatro veces consecutivas sobre el pie preferido antes de detenerse.',
        conditions: ['cuatro saltos consecutivos', 'sobre el pie preferido', 'antes de detenerse'] },
    ]),
  skill('skip', 'locomotor', 4, 'Skip (paso-salto alternado)', 'Skip', 2,
    'Un trial es un recorrido haciendo skip de un cono al otro.', [
      { es: 'Paso hacia adelante seguido de un salto sobre el mismo pie.',
        conditions: ['paso hacia adelante', 'seguido de un salto', 'sobre el mismo pie'] },
      { es: 'Los brazos están flexionados y se mueven en oposición a las piernas para producir fuerza.',
        conditions: ['brazos flexionados', 'en oposición a las piernas', 'para producir fuerza'] },
      { es: 'Completa cuatro skips continuos, rítmicos y alternados.',
        conditions: ['cuatro skips', 'continuos', 'rítmicos', 'alternados'] },
    ]),
  skill('horizontal_jump', 'locomotor', 5, 'Salto horizontal', 'Horizontal jump', 2,
    'Un trial es un salto, desde la preparación detrás de la línea hasta el aterrizaje.', [
      { es: 'Antes del despegue, ambas rodillas están flexionadas y los brazos están extendidos detrás de la espalda.',
        conditions: ['antes del despegue', 'ambas rodillas flexionadas', 'brazos extendidos detrás de la espalda'] },
      { es: 'Los brazos se extienden con fuerza hacia adelante y hacia arriba, llegando por encima de la cabeza.',
        conditions: ['extensión enérgica hacia adelante y arriba', 'los brazos llegan por encima de la cabeza'] },
      { es: 'Ambos pies despegan del suelo juntos y aterrizan juntos.',
        conditions: ['ambos pies despegan juntos', 'ambos pies aterrizan juntos'] },
      { es: 'Ambos brazos son llevados con fuerza hacia abajo durante el aterrizaje.',
        conditions: ['ambos brazos', 'movimiento enérgico hacia abajo', 'durante el aterrizaje'] },
    ]),
  skill('slide', 'locomotor', 6, 'Desplazamiento lateral (slide)', 'Slide', 2,
    'Un trial comprende deslizarse hacia la dirección que el niño elige primero y luego regresar deslizándose al punto de partida. Ida y vuelta forman un solo trial (un solo segmento).', [
      { es: 'El cuerpo está girado de lado, de modo que los hombros permanecen alineados con la línea del suelo (puntuar solo en el lado preferido).',
        conditions: ['cuerpo de lado', 'hombros alineados con la línea del suelo', 'se puntúa solo en el lado preferido'] },
      { es: 'Paso lateral con el pie guía, seguido de un deslizamiento del pie de arrastre en el que ambos pies se despegan brevemente de la superficie (puntuar solo en el lado preferido).',
        conditions: ['paso lateral con el pie guía', 'deslizamiento del pie de arrastre', 'breve fase con ambos pies fuera de la superficie', 'se puntúa solo en el lado preferido'] },
      { es: 'Realiza cuatro deslizamientos continuos hacia el lado preferido.',
        conditions: ['cuatro deslizamientos', 'continuos', 'hacia el lado preferido'] },
      { es: 'Realiza cuatro deslizamientos continuos hacia el lado no preferido.',
        conditions: ['cuatro deslizamientos', 'continuos', 'hacia el lado no preferido'] },
    ]),
  // ------------------------------------------------------------- Ball skills (ERF pp. 3-4)
  skill('strike_two_hands', 'ball_skills', 1, 'Golpe con dos manos a una pelota estática', 'Two-hand strike of a stationary ball', 3,
    'Un trial es un swing completo con el bate sobre la pelota colocada en el soporte, incluyendo la trayectoria de la pelota.', [
      { es: 'La mano preferida del niño agarra el bate por encima de la mano no preferida.',
        conditions: ['mano preferida', 'por encima de la mano no preferida'] },
      { es: 'La cadera y el hombro del lado no preferido del niño están orientados directamente hacia adelante.',
        conditions: ['cadera/hombro del lado no preferido', 'orientados directamente hacia adelante'] },
      { es: 'La cadera y el hombro rotan y desrotan durante el swing.',
        conditions: ['rotación de cadera y hombro', 'desrotación', 'durante el swing'] },
      { es: 'Da un paso con el pie no preferido.',
        conditions: ['paso', 'con el pie no preferido'] },
      { es: 'Golpea la pelota y la envía recta hacia adelante.',
        conditions: ['golpea la pelota', 'la pelota sale recta hacia adelante'] },
    ]),
  skill('strike_one_hand', 'ball_skills', 2, 'Golpe de derecha con una mano a una pelota autobotada', 'One-hand forehand strike of self-bounced ball', 3,
    'Un trial comprende dejar caer la pelota, el bote y el golpe con la paleta hacia la pared, con su seguimiento.', [
      { es: 'El niño lleva la paleta hacia atrás (backswing) cuando la pelota bota.',
        conditions: ['backswing con la paleta', 'sincronizado con el bote de la pelota'] },
      { es: 'Da un paso con el pie no preferido.',
        conditions: ['paso', 'con el pie no preferido'] },
      { es: 'Golpea la pelota hacia la pared.',
        conditions: ['golpea la pelota', 'en dirección a la pared'] },
      { es: 'La paleta continúa su recorrido hacia el hombro no preferido.',
        conditions: ['seguimiento de la paleta', 'hacia el hombro no preferido'] },
    ]),
  skill('dribble_one_hand', 'ball_skills', 3, 'Bote estacionario con una mano', 'One-hand stationary dribble', 3,
    'Un trial comprende botar la pelota con una mano al menos cuatro veces seguidas sin mover los pies y detenerse atrapando la pelota.', [
      { es: 'Contacta la pelota con una mano aproximadamente a la altura de la cintura.',
        conditions: ['contacto con una mano', 'aproximadamente a la altura de la cintura'] },
      { es: 'Empuja la pelota con las yemas de los dedos (no la palmotea).',
        conditions: ['empuja con las yemas de los dedos', 'no palmotea la pelota'] },
      { es: 'Mantiene el control de la pelota durante al menos cuatro botes consecutivos sin mover los pies para recuperarla.',
        conditions: ['control de la pelota', 'al menos cuatro botes consecutivos', 'sin mover los pies para recuperarla'] },
    ]),
  skill('catch_two_hands', 'ball_skills', 4, 'Recepción con dos manos', 'Two-hand catch', 3,
    'Un trial es un lanzamiento por debajo hacia el pecho del niño y su recepción. Solo cuentan los trials en que el lanzamiento llega cerca del pecho del niño; un lanzamiento que no llega cerca del pecho no es un trial (marcar el intento como "no cuenta").', [
      { es: 'Las manos del niño están colocadas delante del cuerpo con los codos flexionados.',
        conditions: ['manos delante del cuerpo', 'codos flexionados'] },
      { es: 'Los brazos se extienden para alcanzar la pelota cuando esta llega.',
        conditions: ['extensión de los brazos', 'para alcanzar la pelota', 'cuando llega'] },
      { es: 'La pelota es atrapada solo con las manos.',
        conditions: ['atrapa la pelota', 'solo con las manos'] },
    ]),
  skill('kick', 'ball_skills', 5, 'Patear una pelota estática', 'Kick a stationary ball', 3,
    'Un trial comprende la carrera de aproximación y la patada a la pelota hacia la pared.', [
      { es: 'Aproximación rápida y continua a la pelota.',
        conditions: ['aproximación rápida', 'aproximación continua'] },
      { es: 'El niño da una zancada alargada o un salto justo antes del contacto con la pelota.',
        conditions: ['zancada alargada o salto', 'justo antes del contacto'] },
      { es: 'El pie que no patea se coloca cerca de la pelota.',
        conditions: ['pie que no patea', 'colocado cerca de la pelota'] },
      { es: 'Patea la pelota con el empeine o con el interior del pie preferido (no con la punta).',
        conditions: ['contacto con empeine o interior del pie', 'pie preferido', 'no con la punta'] },
    ]),
  skill('overhand_throw', 'ball_skills', 6, 'Lanzamiento por encima del hombro', 'Overhand throw', 4,
    'Un trial es un lanzamiento fuerte a la pared desde detrás de la línea, desde el armado hasta el seguimiento.', [
      { es: 'El armado (windup) se inicia con un movimiento descendente de la mano y el brazo.',
        conditions: ['inicio del armado', 'movimiento descendente de mano y brazo'] },
      { es: 'Rota la cadera y el hombro hasta un punto en que el lado que no lanza queda frente a la pared.',
        conditions: ['rotación de cadera y hombro', 'el lado que no lanza queda frente a la pared'] },
      { es: 'Da un paso hacia la pared con el pie opuesto a la mano que lanza.',
        conditions: ['paso', 'con el pie opuesto a la mano que lanza', 'hacia la pared'] },
      { es: 'Después de soltar la pelota, la mano que lanza continúa su recorrido cruzando el cuerpo hacia la cadera del lado que no lanza.',
        conditions: ['seguimiento después de soltar', 'cruzando el cuerpo', 'hacia la cadera del lado que no lanza'] },
    ]),
  skill('underhand_throw', 'ball_skills', 7, 'Lanzamiento por debajo del hombro', 'Underhand throw', 4,
    'Un trial es un lanzamiento por debajo hacia la pared desde detrás de la línea, hasta el impacto y el seguimiento.', [
      { es: 'La mano preferida se balancea hacia abajo y hacia atrás, llegando por detrás del tronco.',
        conditions: ['mano preferida', 'balanceo hacia abajo y atrás', 'llega por detrás del tronco'] },
      { es: 'Da un paso hacia adelante con el pie opuesto a la mano que lanza.',
        conditions: ['paso hacia adelante', 'con el pie opuesto a la mano que lanza'] },
      { es: 'La pelota se lanza hacia adelante y golpea la pared sin botar.',
        conditions: ['lanzamiento hacia adelante', 'golpea la pared', 'sin botar antes'] },
      { es: 'Después de soltar la pelota, la mano continúa su recorrido al menos hasta la altura del pecho.',
        conditions: ['seguimiento después de soltar', 'al menos hasta la altura del pecho'] },
    ]),
]

const CATALOGS: Record<string, Catalog> = {
  [CATALOG_VERSION]: { version: CATALOG_VERSION, skills: SKILLS_V1 },
}

export function getCatalog(version: string = CATALOG_VERSION): Catalog {
  const catalog = CATALOGS[version]
  if (!catalog) throw new Error(`Versión de catálogo TGMD-3 desconocida: ${version}`)
  return catalog
}

export function isKnownCatalogVersion(version: string) {
  return Object.hasOwn(CATALOGS, version)
}

export const SKILL_IDS: readonly SkillId[] = SKILLS_V1.map((s) => s.id)

export const SUBTEST_OF: Record<SkillId, Subtest> = Object.fromEntries(
  SKILLS_V1.map((s) => [s.id, s.subtest]),
) as Record<SkillId, Subtest>

export const SUBTESTS: readonly Subtest[] = ['locomotor', 'ball_skills']

export const SUBTEST_LABEL: Record<Subtest, string> = {
  locomotor: 'Locomoción',
  ball_skills: 'Habilidades con pelota',
}

export function skillById(skillId: SkillId, version: string = CATALOG_VERSION): CatalogSkill {
  const found = getCatalog(version).skills.find((s) => s.id === skillId)
  if (!found) throw new Error(`Habilidad TGMD-3 desconocida: ${String(skillId)}`)
  return found
}

export function criteriaForSkill(skillId: SkillId, version: string = CATALOG_VERSION): CatalogCriterion[] {
  return skillById(skillId, version).criteria
}

export function criterionById(id: string, version: string = CATALOG_VERSION): CatalogCriterion | undefined {
  for (const s of getCatalog(version).skills) {
    const found = s.criteria.find((c) => c.id === id)
    if (found) return found
  }
  return undefined
}

export function skillMax(skillId: SkillId, version: string = CATALOG_VERSION) {
  return criteriaForSkill(skillId, version).length * TRIAL_KEYS.length
}

export function subtestMax(subtest: Subtest, version: string = CATALOG_VERSION) {
  return getCatalog(version)
    .skills.filter((s) => s.subtest === subtest)
    .reduce((sum, s) => sum + s.criteria.length * TRIAL_KEYS.length, 0)
}

export function totalMax(version: string = CATALOG_VERSION) {
  return SUBTESTS.reduce((sum, s) => sum + subtestMax(s, version), 0)
}

export function slotKey(criterionId: CriterionId, trial: TrialKey): SlotKey {
  return `${criterionId}__${trial}`
}

export function parseSlotKey(key: string): { criterionId: CriterionId; trial: TrialKey } | null {
  const match = /^([a-z_]+__c\d+)__(t1|t2)$/.exec(key)
  if (!match) return null
  return { criterionId: match[1] as CriterionId, trial: match[2] as TrialKey }
}

/** Slot keys for the given skills and trials, in catalog order. */
export function slotKeysFor(
  skills: readonly SkillId[],
  trialsBySkill: (skill: SkillId) => readonly TrialKey[] = () => TRIAL_KEYS,
  version: string = CATALOG_VERSION,
): SlotKey[] {
  const wanted = new Set(skills)
  const keys: SlotKey[] = []
  for (const s of getCatalog(version).skills) {
    if (!wanted.has(s.id)) continue
    const trials = trialsBySkill(s.id)
    for (const c of s.criteria) {
      for (const t of TRIAL_KEYS) if (trials.includes(t)) keys.push(slotKey(c.id, t))
    }
  }
  return keys
}
