import { serverTimestamp, writeBatch } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import type { Campaign, Case, UserProfile } from '../domain/model.ts'
import { initialSelection, pendingSkills, requiredSlots } from '../domain/cases/selection.ts'
import type { Material, MaterialSegmentationDoc } from '../domain/distribution/types.ts'
import { caseIdFor, UNKNOWN_LATERALITY } from '../domain/model.ts'
import { getOne, list, ref } from './refs.ts'

export const listMaterials = async () => (await list<Material>('materials')).sort((a, b) => a.video_id.localeCompare(b.video_id, 'es', { numeric: true }))
export const getSegmentation = (materialId: string) => getOne<MaterialSegmentationDoc>('material_segmentations', materialId)

/** Materiales que pueden registrarse: vigentes, válidos y ya en Google Drive. */
export const registrable = (m: Material) => m.status === 'current' && m.validation === 'valid' && m.sync_state === 'synced' && m.drive_video_id !== null && m.drive_csv_id !== null

/**
 * Registra participantes desde el registro de materiales, sin abrir ninguna
 * carpeta: la segmentación y las huellas vienen de la sincronización, que usó
 * el mismo lector de CSV que la aplicación.
 */
export async function registerFromMaterials(actor: UserProfile, campaign: Campaign, materials: readonly Material[], onProgress?: (done: number) => void): Promise<number> {
  let done = 0
  for (const m of materials) {
    const doc = await getSegmentation(m.material_id)
    if (!doc) throw new Error(`Falta la segmentación de ${m.video_id} en el registro de materiales. Vuelva a sincronizar.`)
    const seg = doc.segmentation
    const selection = initialSelection(seg.segments, campaign.catalog_version)
    const automatic = pendingSkills(selection).length === 0
    const value: Case = {
      case_id: caseIdFor(campaign.campaign_id, m.video_id, 1), campaign_id: campaign.campaign_id, video_id: m.video_id, version: 1, status: 'active', superseded_by: null,
      video_sha256: m.video_sha256, video_size: m.video_size, csv_sha256: m.csv_sha256, segmentation_contract: seg.contract, segmentation_revision: seg.revision,
      fps: seg.fps, segments: seg.segments, catalog_version: campaign.catalog_version, selection,
      selection_state: automatic ? 'confirmed' : 'pending', selection_source: automatic ? 'auto' : null, selected_by: automatic ? actor.uid : null,
      selection_delegate: null, required_slots: requiredSlots(selection, campaign.catalog_version), laterality: UNKNOWN_LATERALITY, started: false,
      created_by: actor.uid, audit_ref: null,
    }
    const batch = writeBatch(db)
    batch.set(ref('cases', value.case_id), { ...value, created_at: serverTimestamp(), updated_at: serverTimestamp() })
    batch.set(ref('rosters', value.case_id), { case_id: value.case_id, campaign_id: value.campaign_id, raters: {}, changed: '', created_at: serverTimestamp(), updated_at: serverTimestamp() })
    await batch.commit()
    done += 1
    onProgress?.(done)
  }
  return done
}
