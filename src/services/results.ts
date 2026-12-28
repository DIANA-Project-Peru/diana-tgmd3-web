import { validityKey, type Snapshot } from '../domain/results/currency.ts'
import { listCampaignAdjudications } from './adjudications.ts'
import { listCampaignAssignments } from './assignments.ts'
import { listCases } from './cases.ts'
import { listCampaignSubmitted } from './evaluations.ts'

const ATTEMPTS = 3

/**
 * Lee casos, asignaciones, evaluaciones y adjudicaciones como un conjunto
 * coherente. Relee lo que define la vigencia al terminar: si alguien lo cambió
 * entre medias, repite, y si no se estabiliza falla en vez de mezclar estados.
 */
export async function loadSnapshot(campaignId: string): Promise<Snapshot> {
  const plan = async () => {
    const [cases, assignments] = await Promise.all([listCases(campaignId), listCampaignAssignments(campaignId)])
    return { cases, assignments }
  }
  let before = await plan()
  for (let i = 0; i < ATTEMPTS; i += 1) {
    const [evaluations, adjudications] = await Promise.all([listCampaignSubmitted(campaignId), listCampaignAdjudications(campaignId)])
    const after = await plan()
    if (validityKey(before) === validityKey(after)) return { ...after, evaluations, adjudications }
    before = after
  }
  throw new Error('La campaña está cambiando en este momento. Espere un minuto y vuelva a cargar los resultados.')
}
