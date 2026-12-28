// Contratos persistidos en Firestore. docs/04_MODELO_DATOS_FIRESTORE.md describe
// cada colección y firestore.rules los hace cumplir. Los tiempos son segundos
// absolutos del video; las marcas de fecha son Timestamp del servidor.
import type { DecisionMap, SkillId, SlotKey } from './tgmd3/types.ts'
import { Sha256 } from './sha256.ts'

export type Role = 'admin' | 'supervisor' | 'rater' | 'adjudicator'
export const ROLES: readonly Role[] = ['admin', 'supervisor', 'rater', 'adjudicator']
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrador',
  supervisor: 'Supervisor',
  rater: 'Evaluador',
  adjudicator: 'Adjudicador',
}

export interface UserProfile {
  uid: string
  email: string
  display_name: string
  /** Código seudónimo que aparece en exportaciones. */
  code: string
  role: Role
  status: 'active' | 'disabled'
  created_by: string
  created_at?: unknown
  updated_at?: unknown
  audit_ref: string
}

export type SelectionMode = 'supervisor' | 'rater'

export interface Campaign {
  campaign_id: string
  project: string
  name: string
  /** Quién confirma la pareja de intentos cuando no es automática. */
  selection_mode: SelectionMode
  catalog_version: string
  status: 'active' | 'closed'
  created_by: string
  created_at?: unknown
  updated_at?: unknown
}

export type Eligibility = 'eligible' | 'evaluator_choice' | 'not_eligible'

export interface CaseSegment {
  /** segment_index original, como texto. Único dentro del video. */
  id: string
  skill: SkillId
  repeat: number
  start: number
  end: number
  proposal_id: string
  eligibility: Eligibility
  reason: string
}

export type DiscardRole = 'practice' | 'additional' | 'interrupted' | 'incomplete' | 'not_scorable' | 'other'
export const DISCARD_ROLE_LABEL: Record<DiscardRole, string> = {
  practice: 'Práctica',
  additional: 'Intento adicional',
  interrupted: 'Interrumpido',
  incomplete: 'Segmento incompleto',
  not_scorable: 'No evaluable',
  other: 'Otro motivo',
}

export interface SkillSelection {
  /** `pending`: nadie confirmó todavía qué intentos se puntúan. */
  status: 'pending' | 'administered' | 'not_administered'
  t1: string | null
  t2: string | null
  /** Segmento no elegido -> papel. Conserva la trazabilidad de descartes. */
  discarded: Record<string, DiscardRole>
  note: string
}

export type SelectionMap = Record<SkillId, SkillSelection>

/**
 * `not_established`: se comprobó y el niño no tiene preferencia definida
 * (casilla «Not Established» del formulario). `unknown`: no hay registro.
 */
export type LateralityValue = 'right' | 'left' | 'not_established' | 'unknown'
export type LateralitySource = 'original_record' | 'documented_observation' | 'unknown'
export type LateralityAspect = 'hand' | 'foot' | 'direction'

/** Referencia común de lateralidad. Cada aspecto tiene su propia fuente. */
export interface Laterality {
  hand: LateralityValue
  hand_source: LateralitySource
  foot: LateralityValue
  foot_source: LateralitySource
  /** Dirección preferida en el desplazamiento lateral; el formulario no la registra. */
  direction: LateralityValue
  direction_source: LateralitySource
  note: string
  recorded_by: string | null
}

export const UNKNOWN_LATERALITY: Laterality = {
  hand: 'unknown', hand_source: 'unknown', foot: 'unknown', foot_source: 'unknown',
  direction: 'unknown', direction_source: 'unknown', note: '', recorded_by: null,
}

export interface Case {
  case_id: string
  campaign_id: string
  video_id: string
  version: number
  status: 'active' | 'superseded'
  superseded_by: string | null
  video_sha256: string
  video_size: number
  csv_sha256: string
  segmentation_contract: string
  segmentation_revision: string
  fps: number | null
  segments: CaseSegment[]
  catalog_version: string
  selection: SelectionMap
  selection_state: 'pending' | 'confirmed'
  selection_source: 'auto' | 'supervisor' | 'rater' | null
  selected_by: string | null
  /** Evaluador autorizado a confirmar la pareja (campañas en modo `rater`). */
  selection_delegate: string | null
  required_slots: SlotKey[]
  /** Se congela con `started`, como la pareja de intentos. */
  laterality: Laterality
  /** true desde que existe la primera evaluación: congela selección y lateralidad. */
  started: boolean
  created_by: string
  created_at?: unknown
  updated_at?: unknown
  audit_ref: string | null
}

/**
 * Evaluadores vigentes de un caso y su revisión. Solo lo leen dirección y
 * adjudicación: el caso, que sí leen los evaluadores, no revela quién más puntúa.
 */
export interface Roster {
  case_id: string
  campaign_id: string
  raters: Record<string, number>
  /** Evaluador afectado por la última escritura; lo comprueban las reglas. */
  changed: string
  created_at?: unknown
  updated_at?: unknown
}

export type AssignmentStatus = 'assigned' | 'in_progress' | 'submitted' | 'reopened' | 'withdrawn'

export interface Assignment {
  assignment_id: string
  case_id: string
  campaign_id: string
  video_id: string
  rater_uid: string
  rater_code: string
  video_sha256: string
  csv_sha256: string
  /** Revisión vigente de la evaluación; aumenta en cada reapertura. */
  revision: number
  status: AssignmentStatus
  decided: number
  required: number
  incident: string
  reopen_reason: string
  created_by: string
  created_at?: unknown
  updated_at?: unknown
  audit_ref: string | null
}

export interface Evaluation {
  evaluation_id: string
  case_id: string
  campaign_id: string
  video_id: string
  rater_uid: string
  rater_code: string
  revision: number
  video_sha256: string
  csv_sha256: string
  segmentation_revision: string
  catalog_version: string
  guidance_version: string
  scoring_version: string
  decisions: DecisionMap
  /** Instante del video (s) que respalda una decisión. */
  evidence: Partial<Record<SlotKey, number>>
  /** Clave: habilidad o casilla. */
  notes: Record<string, string>
  status: 'draft' | 'submitted'
  /** Contador de escrituras: control optimista de concurrencia. */
  seq: number
  /** Segundos de trabajo activo (ver docs/16). No es el tiempo transcurrido. */
  active_sec: number
  application_version: string
  created_at?: unknown
  updated_at?: unknown
  submitted_at?: unknown
  audit_ref: string | null
}

/**
 * `verified`: el equipo del adjudicador tenía el MP4 y el CSV del caso.
 * `not_required`: no había discrepancias y no se cambió ningún acuerdo.
 */
export interface AdjudicationMaterial {
  state: 'verified' | 'not_required'
  video_sha256: string
  csv_sha256: string
}

export interface Adjudication {
  adjudication_id: string
  case_id: string
  campaign_id: string
  video_id: string
  /** evaluation_id comparadas, ordenadas (2 o 3). */
  based_on: string[]
  adjudicator_uid: string
  adjudicator_code: string
  catalog_version: string
  scoring_version: string
  final_decisions: DecisionMap
  justifications: Partial<Record<SlotKey, string>>
  /** Declaración del cliente al cerrar; null en borrador. */
  material: AdjudicationMaterial | null
  application_version: string
  status: 'draft' | 'final'
  seq: number
  created_at?: unknown
  updated_at?: unknown
  finalized_at?: unknown
  audit_ref: string | null
}

export type AuditType =
  | 'user_created'
  | 'user_updated'
  | 'selection_confirmed'
  | 'laterality_recorded'
  | 'case_superseded'
  | 'assignment_reopened'
  | 'assignment_withdrawn'
  | 'evaluation_submitted'
  | 'adjudication_final'

export interface AuditEvent {
  type: AuditType
  /** Ruta del documento afectado: `coleccion/id`. */
  target: string
  campaign_id: string | null
  actor_uid: string
  actor_role: Role
  at?: unknown
  detail: string
}

export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/
export const caseIdFor = (campaignId: string, videoId: string, version: number) => `${campaignId}__${videoId}__v${version}`
export const assignmentIdFor = (caseId: string, uid: string) => `${caseId}__${uid}`
export const evaluationIdFor = (caseId: string, uid: string, revision: number) => `${caseId}__${uid}__r${revision}`
/** Orden canónico de las fuentes de una adjudicación. */
export const canonicalSources = (evaluationIds: readonly string[]) => [...new Set(evaluationIds)].sort()

export const sameSources = (a: readonly string[], b: readonly string[]) =>
  canonicalSources(a).join('|') === canonicalSources(b).join('|')

/**
 * Identidad de una adjudicación: SHA-256 de sus fuentes exactas en orden
 * canónico. Cada `evaluation_id` incluye caso, versión, evaluador y revisión.
 * Las reglas recalculan este id y rechazan cualquier otro.
 */
export const adjudicationIdFor = (caseId: string, evaluationIds: readonly string[]) =>
  `${caseId}__adj_${new Sha256().update(new TextEncoder().encode(canonicalSources(evaluationIds).join('|'))).digestHex()}`
