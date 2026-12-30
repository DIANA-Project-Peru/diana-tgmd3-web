import { runTransaction, serverTimestamp, setDoc } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import { isDenied } from '../firebase/errors.ts'
import { reviewIdFor, type AdjudicationMaterial, type Case, type Evaluation, type Review, type UserProfile } from '../domain/model.ts'
import { SCORING_VERSION } from '../domain/tgmd3/scoring.ts'
import { APP_VERSION } from '../version.ts'
import { audit, eq, getOne, list, ref } from './refs.ts'

export const listCampaignReviews = (campaignId: string) => list<Review>('reviews', eq('campaign_id', campaignId))
export const getReview = (id: string) => getOne<Review>('reviews', id)

export class StaleReviewError extends Error {
  constructor() { super('La evaluación cambió (se reabrió o cambió el diseño del caso). Esta revisión ya no es vigente: vuelva a la lista.') }
}

/** Abre o crea la revisión de esta evaluación exacta. */
export async function openReview(actor: UserProfile, c: Case, e: Evaluation): Promise<Review> {
  const id = reviewIdFor(e.evaluation_id)
  const existing = await getReview(id)
  if (existing) return existing
  const draft: Review = {
    review_id: id, case_id: c.case_id, campaign_id: c.campaign_id, video_id: c.video_id, evaluation_id: e.evaluation_id,
    reviewer_uid: actor.uid, reviewer_code: actor.code, catalog_version: c.catalog_version, scoring_version: SCORING_VERSION,
    outcome: null, comments: '', revised_decisions: {}, justifications: {}, material: null, application_version: APP_VERSION,
    status: 'draft', seq: 0, audit_ref: null,
  }
  try {
    await setDoc(ref('reviews', id), { ...draft, created_at: serverTimestamp(), updated_at: serverTimestamp() })
  } catch (error) {
    const other = await getReview(id)
    if (other) return other
    throw isDenied(error) ? new StaleReviewError() : error
  }
  return draft
}

async function write(r: Review, change: (tx: Parameters<Parameters<typeof runTransaction>[1]>[0]) => Record<string, unknown>) {
  const target = ref('reviews', r.review_id)
  try {
    await runTransaction(db, async (tx) => {
      const server = (await tx.get(target)).data() as Review
      if (server.seq !== r.seq) throw new Error('Otra sesión modificó esta revisión. Vuelva a abrirla.')
      tx.update(target, { ...change(tx), seq: r.seq + 1, updated_at: serverTimestamp() })
    })
  } catch (e) {
    throw isDenied(e) ? new StaleReviewError() : e
  }
}

const body = (r: Review) => ({ outcome: r.outcome, comments: r.comments, revised_decisions: r.revised_decisions, justifications: r.justifications })

export async function saveReview(r: Review): Promise<number> {
  await write(r, () => body(r))
  return r.seq + 1
}

export const finalizeReview = (actor: UserProfile, r: Review, material: AdjudicationMaterial | null) =>
  write(r, (tx) => ({
    ...body(r), status: 'final', material, finalized_at: serverTimestamp(),
    audit_ref: audit(tx, actor, 'review_final', ref('reviews', r.review_id), r.campaign_id, `resultado: ${r.outcome}`),
  }))
