import { serverTimestamp, setDoc, updateDoc } from 'firebase/firestore/lite'
import { ID_PATTERN, type Campaign, type SelectionMode, type UserProfile } from '../domain/model.ts'
import type { RoundKind } from '../domain/distribution/types.ts'
import { CATALOG_VERSION } from '../domain/tgmd3/catalog.ts'
import { getOne, list, ref } from './refs.ts'

export const getCampaign = (id: string) => getOne<Campaign>('campaigns', id)
export const listCampaigns = async () => (await list<Campaign>('campaigns')).sort((a, b) => a.campaign_id.localeCompare(b.campaign_id))

export async function createCampaign(actor: UserProfile, input: { campaign_id: string; project: string; name: string; selection_mode: SelectionMode }) {
  if (!ID_PATTERN.test(input.campaign_id) || input.campaign_id.includes('__')) throw new Error('El código solo admite letras, números, guion y guion bajo simple (máximo 40).')
  if (await getCampaign(input.campaign_id)) throw new Error('Ya existe un estudio con ese código.')
  await setDoc(ref('campaigns', input.campaign_id), {
    ...input, catalog_version: CATALOG_VERSION, status: 'active', created_by: actor.uid, created_at: serverTimestamp(), updated_at: serverTimestamp(),
  })
}

export const updateCampaign = (id: string, changes: Partial<Pick<Campaign, 'name' | 'project' | 'selection_mode' | 'status'>>) =>
  updateDoc(ref('campaigns', id), { ...changes, updated_at: serverTimestamp() })

/**
 * Ronda independiente de un estudio (por ejemplo, piloto). Tiene casos propios:
 * una evaluación piloto y una definitiva del mismo video y evaluador nunca se mezclan.
 */
export async function createRound(actor: UserProfile, parent: Campaign, input: { suffix: string; label: string; kind: RoundKind }): Promise<string> {
  const campaign_id = `${parent.campaign_id}-${input.suffix.trim().toUpperCase()}`
  if (!ID_PATTERN.test(campaign_id) || campaign_id.includes('__')) throw new Error('El código de la ronda solo admite letras, números y guiones (máximo 40 caracteres en total).')
  if (await getCampaign(campaign_id)) throw new Error('Ya existe una ronda o un estudio con ese código.')
  await setDoc(ref('campaigns', campaign_id), {
    campaign_id, project: parent.project, name: `${parent.name} · ${input.label.trim()}`, selection_mode: parent.selection_mode, catalog_version: CATALOG_VERSION,
    status: 'active', created_by: actor.uid, created_at: serverTimestamp(), updated_at: serverTimestamp(),
    round_of: parent.campaign_id, round_kind: input.kind, round_label: input.label.trim(),
  })
  return campaign_id
}
