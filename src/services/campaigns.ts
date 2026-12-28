import { serverTimestamp, setDoc, updateDoc } from 'firebase/firestore/lite'
import { ID_PATTERN, type Campaign, type SelectionMode, type UserProfile } from '../domain/model.ts'
import { CATALOG_VERSION } from '../domain/tgmd3/catalog.ts'
import { getOne, list, ref } from './refs.ts'

export const getCampaign = (id: string) => getOne<Campaign>('campaigns', id)
export const listCampaigns = async () => (await list<Campaign>('campaigns')).sort((a, b) => a.campaign_id.localeCompare(b.campaign_id))

export async function createCampaign(actor: UserProfile, input: { campaign_id: string; project: string; name: string; selection_mode: SelectionMode }) {
  if (!ID_PATTERN.test(input.campaign_id) || input.campaign_id.includes('__')) throw new Error('El código solo admite letras, números, guion y guion bajo simple (máximo 40).')
  if (await getCampaign(input.campaign_id)) throw new Error('Ya existe una campaña con ese código.')
  await setDoc(ref('campaigns', input.campaign_id), {
    ...input, catalog_version: CATALOG_VERSION, status: 'active', created_by: actor.uid, created_at: serverTimestamp(), updated_at: serverTimestamp(),
  })
}

export const updateCampaign = (id: string, changes: Partial<Pick<Campaign, 'name' | 'project' | 'selection_mode' | 'status'>>) =>
  updateDoc(ref('campaigns', id), { ...changes, updated_at: serverTimestamp() })
