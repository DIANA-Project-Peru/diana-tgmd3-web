import { runTransaction, serverTimestamp, setDoc } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import { adjudicationIdFor, type Adjudication, type AuditEvent, type Case, type Evaluation, type UserProfile } from '../domain/model.ts'
import { SCORING_VERSION } from '../domain/tgmd3/scoring.ts'
import type { DecisionMap } from '../domain/tgmd3/types.ts'
import { audit, eq, getOne, list, ref } from './refs.ts'

export const listCampaignAdjudications = (campaignId: string) => list<Adjudication>('adjudications', eq('campaign_id', campaignId))

const opening = new Map<string, Promise<Adjudication>>()

/** Abre o crea la adjudicación. Dos llamadas simultáneas comparten el resultado. */
export function openAdjudication(actor: UserProfile, c: Case, evaluations: readonly Evaluation[], agreed: DecisionMap): Promise<Adjudication> {
  const id = adjudicationIdFor(c.case_id, evaluations.map((e) => e.revision))
  const running = opening.get(id) ?? createOrRead(id, actor, c, evaluations, agreed).finally(() => opening.delete(id))
  opening.set(id, running)
  return running
}

async function createOrRead(id: string, actor: UserProfile, c: Case, evaluations: readonly Evaluation[], agreed: DecisionMap): Promise<Adjudication> {
  const existing = await getOne<Adjudication>('adjudications', id)
  if (existing) return existing
  const draft: Adjudication = {
    adjudication_id: id, case_id: c.case_id, campaign_id: c.campaign_id, video_id: c.video_id,
    based_on: evaluations.map((e) => e.evaluation_id).sort(), adjudicator_uid: actor.uid, adjudicator_code: actor.code,
    catalog_version: c.catalog_version, scoring_version: SCORING_VERSION, final_decisions: agreed, justifications: {}, status: 'draft', seq: 0, audit_ref: null,
  }
  try {
    await setDoc(ref('adjudications', id), { ...draft, created_at: serverTimestamp(), updated_at: serverTimestamp() })
  } catch (e) {
    // Otra pestaña u otro adjudicador pudo crearla un instante antes.
    const other = await getOne<Adjudication>('adjudications', id)
    if (!other) throw e
    return other
  }
  return draft
}

/** Guarda el borrador. Falla si otra sesión escribió después de `seq`. */
export async function saveAdjudication(a: Adjudication): Promise<number> {
  return runTransaction(db, async (tx) => {
    const target = ref('adjudications', a.adjudication_id)
    const server = (await tx.get(target)).data() as Adjudication
    if (server.seq !== a.seq) throw new Error('Otra sesión modificó esta adjudicación. Vuelva a abrirla.')
    tx.update(target, { final_decisions: a.final_decisions, justifications: a.justifications, seq: a.seq + 1, updated_at: serverTimestamp() })
    return a.seq + 1
  })
}

export async function finalizeAdjudication(actor: UserProfile, a: Adjudication): Promise<void> {
  await runTransaction(db, async (tx) => {
    const target = ref('adjudications', a.adjudication_id)
    const server = (await tx.get(target)).data() as Adjudication
    if (server.seq !== a.seq) throw new Error('Otra sesión modificó esta adjudicación. Vuelva a abrirla.')
    const audit_ref = audit(tx, actor, 'adjudication_final', target, a.campaign_id)
    tx.update(target, { status: 'final', finalized_at: serverTimestamp(), updated_at: serverTimestamp(), seq: a.seq + 1, audit_ref })
  })
}

export const listAudit = (campaignId: string) => list<AuditEvent>('audit_events', eq('campaign_id', campaignId))
