import { runTransaction, serverTimestamp, setDoc } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import { isDenied } from '../firebase/errors.ts'
import { adjudicationIdFor, canonicalSources, sameSources, type Adjudication, type AdjudicationMaterial, type AuditEvent, type Case, type Evaluation, type UserProfile } from '../domain/model.ts'
import { SCORING_VERSION } from '../domain/tgmd3/scoring.ts'
import type { DecisionMap } from '../domain/tgmd3/types.ts'
import { APP_VERSION } from '../version.ts'
import { audit, eq, getOne, list, ref } from './refs.ts'

export const listCampaignAdjudications = (campaignId: string) => list<Adjudication>('adjudications', eq('campaign_id', campaignId))
export const getAdjudication = (id: string) => getOne<Adjudication>('adjudications', id)

export class StaleSourcesError extends Error {
  constructor() { super('Las evaluaciones de este caso cambiaron mientras trabajaba. Esta adjudicación ya no es vigente: vuelva a la lista y abra la nueva.') }
}

const opening = new Map<string, Promise<Adjudication>>()

/**
 * Abre o crea la adjudicación de estas evaluaciones exactas. Dos llamadas
 * simultáneas comparten el resultado. Nunca devuelve una con otras fuentes.
 */
export async function openAdjudication(actor: UserProfile, c: Case, evaluations: readonly Evaluation[], agreed: DecisionMap): Promise<Adjudication> {
  const sources = canonicalSources(evaluations.map((e) => e.evaluation_id))
  const id = adjudicationIdFor(c.case_id, sources)
  const running = opening.get(id) ?? createOrRead(id, actor, c, sources, agreed).finally(() => opening.delete(id))
  opening.set(id, running)
  const found = await running
  if (!sameSources(found.based_on, sources) || found.case_id !== c.case_id) throw new Error('La adjudicación encontrada no corresponde a estas evaluaciones. No se abrió: avise a un administrador.')
  return found
}

async function createOrRead(id: string, actor: UserProfile, c: Case, sources: string[], agreed: DecisionMap): Promise<Adjudication> {
  const existing = await getAdjudication(id)
  if (existing) return existing
  const draft: Adjudication = {
    adjudication_id: id, case_id: c.case_id, campaign_id: c.campaign_id, video_id: c.video_id,
    based_on: sources, adjudicator_uid: actor.uid, adjudicator_code: actor.code,
    catalog_version: c.catalog_version, scoring_version: SCORING_VERSION, final_decisions: agreed, justifications: {},
    material: null, application_version: APP_VERSION, status: 'draft', seq: 0, audit_ref: null,
  }
  try {
    await setDoc(ref('adjudications', id), { ...draft, created_at: serverTimestamp(), updated_at: serverTimestamp() })
  } catch (e) {
    // Otra pestaña u otro adjudicador pudo crearla un instante antes.
    const other = await getAdjudication(id)
    if (other) return other
    throw isDenied(e) ? new StaleSourcesError() : e
  }
  return draft
}

/** Escribe sobre el borrador leído. Las reglas rechazan fuentes que dejaron de ser vigentes. */
async function write(a: Adjudication, change: (tx: Parameters<Parameters<typeof runTransaction>[1]>[0]) => Record<string, unknown>): Promise<void> {
  const target = ref('adjudications', a.adjudication_id)
  try {
    await runTransaction(db, async (tx) => {
      const server = (await tx.get(target)).data() as Adjudication
      if (server.seq !== a.seq) throw new Error('Otra sesión modificó esta adjudicación. Vuelva a abrirla.')
      tx.update(target, { ...change(tx), seq: a.seq + 1, updated_at: serverTimestamp() })
    })
  } catch (e) {
    throw isDenied(e) ? new StaleSourcesError() : e
  }
}

export async function saveAdjudication(a: Adjudication): Promise<number> {
  await write(a, () => ({ final_decisions: a.final_decisions, justifications: a.justifications }))
  return a.seq + 1
}

export const finalizeAdjudication = (actor: UserProfile, a: Adjudication, material: AdjudicationMaterial) =>
  write(a, (tx) => ({
    status: 'final', material, finalized_at: serverTimestamp(),
    audit_ref: audit(tx, actor, 'adjudication_final', ref('adjudications', a.adjudication_id), a.campaign_id, `material: ${material.state}`),
  }))

export const listAudit = (campaignId: string) => list<AuditEvent>('audit_events', eq('campaign_id', campaignId))
