// Contratos de la distribución de materiales (cuarta iteración). Los comparten
// la aplicación, las funciones de Netlify y la herramienta de sincronización.
// docs/27_MODELO_DATOS_DISTRIBUCION.md describe cada colección; firestore.rules
// las hace cumplir. Ningún documento contiene videos, fotogramas ni rutas locales.
import type { CaseSegment } from '../model.ts'

/* ─── Estudios y rondas ──────────────────────────────────────────────────── */

/**
 * Una ronda es un documento `campaigns` vinculado a su estudio con `round_of`.
 * La ronda principal es el propio estudio (sin `round_of`). Cada ronda tiene
 * casos propios, así que una evaluación piloto y una definitiva del mismo
 * video y evaluador nunca comparten identificador.
 */
export type RoundKind = 'definitive' | 'pilot' | 'training'
export const ROUND_KIND_LABEL: Record<RoundKind, string> = { definitive: 'Definitiva', pilot: 'Piloto', training: 'Capacitación' }

/* ─── Lotes ──────────────────────────────────────────────────────────────── */

export type LotStatus = 'open' | 'closed' | 'archived'

/** `lots/{campaign_id}__{lot_id}`: una entrega administrativa dentro de una ronda. */
export interface Lot {
  lot_id: string
  campaign_id: string
  name: string
  status: LotStatus
  /** Participantes de la entrega. Uno puede estar en varios lotes. */
  video_ids: string[]
  created_by: string
  created_at?: unknown
  updated_at?: unknown
}
export const lotDocId = (campaignId: string, lotId: string) => `${campaignId}__${lotId}`
export const MAX_LOT_SIZE = 1000

/* ─── Materiales ─────────────────────────────────────────────────────────── */

/** Segmentación tal como la lee `readSegmentation`, sin reinterpretar. */
export interface MaterialSegmentation {
  contract: string
  source_id: string
  revision: string
  video_sha256: string | null
  fps: number | null
  segments: CaseSegment[]
}

/**
 * `materials/{material_id}`: una versión concreta (MP4 + CSV) de un participante.
 * El id se deriva de las huellas, así que sincronizar dos veces es idempotente
 * y una versión vinculada a evaluaciones nunca se sobrescribe: otra huella es
 * otro documento.
 */
export interface Material {
  material_id: string
  video_id: string
  status: 'current' | 'superseded'
  superseded_by: string | null
  video_sha256: string
  csv_sha256: string
  video_size: number
  csv_size: number
  /** Identificadores de archivo en Google Drive; null si aún no se subió. */
  drive_video_id: string | null
  drive_csv_id: string | null
  /** Resumen; la segmentación completa está en `material_segmentations/{material_id}`. */
  segments: number
  segmentation_revision: string
  /** Habilidades que necesitan elegir intentos (0 = los dos intentos son directos). */
  pending_skills: number
  validation: 'valid' | 'invalid'
  /** Mensajes de validación (sin datos personales). */
  issues: string[]
  sync_state: 'synced' | 'pending' | 'error'
  sync_error: string
  /** Fecha ISO de la última comprobación de la herramienta de sincronización. */
  checked_at: string
  created_by: string
  created_at?: unknown
  updated_at?: unknown
}
/**
 * `material_segmentations/{material_id}`: la segmentación de una versión. Va
 * aparte para que listar cientos de materiales no descargue miles de segmentos;
 * solo se lee al registrar participantes. Inmutable.
 */
export interface MaterialSegmentationDoc {
  material_id: string
  video_id: string
  segmentation: MaterialSegmentation
  created_by: string
  created_at?: unknown
  updated_at?: unknown
}

export const materialIdFor = (videoId: string, videoSha256: string, csvSha256: string) =>
  `${videoId}__${videoSha256.slice(0, 16)}_${csvSha256.slice(0, 16)}`

/** El material que corresponde a un caso: mismo participante y mismas huellas. */
export const materialOf = <M extends Pick<Material, 'material_id'>>(byId: ReadonlyMap<string, M>, c: { video_id: string; video_sha256: string; csv_sha256: string }) =>
  byId.get(materialIdFor(c.video_id, c.video_sha256, c.csv_sha256)) ?? null

/* ─── Google Drive: vínculos, accesos y trabajos ─────────────────────────── */

/**
 * `drive_links/{uid}`: cuenta de Google comprobada de un usuario de DIANA.
 * Solo la escribe la función `drive-link` tras validar un token de Google
 * emitido para este cliente OAuth: nadie puede declarar la cuenta de otro.
 */
export interface DriveLink {
  uid: string
  google_email: string
  /** Identificador estable de la cuenta de Google (`sub`). */
  google_sub: string
  state: 'linked' | 'unlinked'
  linked_at: string
  updated_at: string
}

export type GrantKind = 'video' | 'csv'
/**
 * `active`: Drive confirmó el permiso. `pending_revoke`: debe retirarse y aún no
 * se confirmó. `revoked`: Drive confirmó que ya no existe. `external`: la cuenta
 * ya tenía acceso antes de DIANA; DIANA no lo gestiona ni lo retira.
 */
export type GrantState = 'active' | 'pending_grant' | 'pending_revoke' | 'revoked' | 'external' | 'error'

/** `drive_grants/{uid}__{file_id}`: un permiso de lectura gestionado por DIANA. */
export interface DriveGrant {
  grant_id: string
  uid: string
  google_email: string
  file_id: string
  material_id: string
  video_id: string
  kind: GrantKind
  /** Id del permiso en Drive cuando DIANA lo creó. */
  permission_id: string | null
  state: GrantState
  /** Por qué existe: `assignment:{assignment_id}` o `review:{case_id}`. */
  reasons: string[]
  error: string
  updated_at: string
}
export const grantIdFor = (uid: string, fileId: string) => `${uid}__${fileId}`

export interface AccessOp {
  action: 'grant' | 'revoke'
  uid: string
  user_code: string
  google_email: string
  file_id: string
  material_id: string
  video_id: string
  kind: GrantKind
  reasons: string[]
}

/** `access_jobs/{job_id}`: plan de «Actualizar accesos», procesado por bloques. */
export interface AccessJob {
  job_id: string
  created_by: string
  scope: { campaign_id: string | null; uid: string | null }
  state: 'ready' | 'running' | 'done' | 'failed'
  ops: AccessOp[]
  /** Índice de la próxima operación pendiente. */
  next: number
  applied: number
  failed: number
  errors: { index: number; message: string }[]
  /** Hasta cuándo un proceso tiene reservado el trabajo (ISO). Evita dos ejecuciones simultáneas. */
  lease_until: string
  created_at: string
  updated_at: string
}

/* ─── Entregas, liberación de espacio e informes locales ─────────────────── */

/**
 * `deliveries/{delivery_id}`: enlace personal de descarga. El id es aleatorio
 * (128 bits) pero no autoriza nada: la página exige la sesión del destinatario
 * y las reglas impiden que otro usuario lea el documento.
 */
export interface Delivery {
  delivery_id: string
  rater_uid: string
  rater_code: string
  campaign_id: string
  /** null: todas las asignaciones de la ronda. */
  lot_id: string | null
  lot_name: string
  status: 'active' | 'revoked'
  created_by: string
  created_at?: unknown
  updated_at?: unknown
}

/** `releases/{release_id}`: autorización administrativa para borrar copias locales. */
export interface Release {
  release_id: string
  campaign_id: string
  lot_id: string | null
  rater_uid: string
  rater_code: string
  video_ids: string[]
  /** Huella del video de cada participante, para comprobar el archivo antes de borrarlo. */
  video_sha256: Record<string, string>
  csv_sha256: Record<string, string>
  bytes: number
  status: 'authorized' | 'revoked'
  note: string
  created_by: string
  created_at?: unknown
  updated_at?: unknown
  audit_ref: string | null
}

/**
 * `local_reports/{uid}__{video_id}`: lo que el evaluador declara de su equipo.
 * `deleted_verified`: la aplicación borró el par y comprobó que ya no existe.
 * `deleted_manual`: la persona confirmó que lo borró a mano; nadie lo comprobó.
 */
export interface LocalReport {
  report_id: string
  uid: string
  video_id: string
  release_id: string
  state: 'deleted_verified' | 'deleted_manual'
  at?: unknown
}
export const localReportIdFor = (uid: string, videoId: string) => `${uid}__${videoId}`

/* ─── API de las funciones (POST JSON con «Authorization: Bearer <ID token>») ─ */

export interface ApiError { ok: false; error: { code: ApiErrorCode; message: string } }
export type ApiErrorCode = 'unauthenticated' | 'forbidden' | 'invalid' | 'conflict' | 'not_configured' | 'drive_unavailable' | 'not_linked' | 'internal'

export interface DriveStatusResponse { ok: true; configured: boolean; link: { google_email: string } | null }
export interface DriveLinkRequest { access_token: string }
export interface DriveUnlinkRequest { unlink: true }
export interface DriveLinkResponse { ok: true; link: { google_email: string } | null }

export interface AccessPlanRequest { campaign_id?: string; uid?: string; dry_run?: boolean }
export interface AccessPlanResponse {
  ok: true
  job_id: string | null
  summary: { grant: number; revoke: number; unchanged: number; missing_material: string[]; unlinked: string[] }
  preview: AccessOp[]
}
export interface AccessRunRequest { job_id: string }
export interface AccessRunResponse {
  ok: true
  state: AccessJob['state']
  next: number
  total: number
  applied: number
  failed: number
  errors: AccessJob['errors']
}

export interface DownloadAccessRequest { case_ids: string[] }
export interface DownloadFile { file_id: string; name: string; size: number; sha256: string }
export interface DownloadItem {
  case_id: string
  video_id: string
  ok: boolean
  error: string
  video: DownloadFile | null
  csv: DownloadFile | null
}
export interface DownloadAccessResponse { ok: true; google_email: string; items: DownloadItem[] }
export const MAX_DOWNLOAD_BATCH = 20
