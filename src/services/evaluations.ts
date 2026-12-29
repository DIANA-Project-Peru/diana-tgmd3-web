import { deleteField, runTransaction, serverTimestamp, updateDoc, writeBatch, type DocumentData, type FieldValue } from 'firebase/firestore/lite'
import { db } from '../firebase/app.ts'
import { errorMessage, isDenied, isNetworkError } from '../firebase/errors.ts'
import { evaluationIdFor, type Assignment, type Case, type Evaluation, type UserProfile } from '../domain/model.ts'
import { GUIDANCE_VERSION } from '../domain/tgmd3/guidance.ts'
import { SCORING_VERSION } from '../domain/tgmd3/scoring.ts'
import type { Transport } from '../state/draftStore.ts'
import { withTimeout } from '../state/timeout.ts'
import type { ActivityMeter } from '../state/activityMeter.ts'
import { APP_VERSION } from '../version.ts'
import { audit, eq, getOne, list, ref } from './refs.ts'

export const getEvaluation = (id: string) => getOne<Evaluation>('evaluations', id)
/** Consultas que las reglas autorizan: solo evaluaciones enviadas. */
export const listCampaignSubmitted = (campaignId: string) => list<Evaluation>('evaluations', eq('campaign_id', campaignId), eq('status', 'submitted'))
export const listCaseSubmitted = (caseId: string) => list<Evaluation>('evaluations', eq('case_id', caseId), eq('status', 'submitted'))
export const listMyEvaluations = (uid: string) => list<Evaluation>('evaluations', eq('rater_uid', uid))

const opening = new Map<string, Promise<Evaluation>>()

/**
 * Abre la revisión vigente o la crea. Dos llamadas simultáneas comparten el resultado.
 * Si vence el plazo, reintentar relee la asignación: si llegó a crearse, se abre la misma.
 */
export function openEvaluation(actor: UserProfile, a: Assignment, c: Case): Promise<Evaluation> {
  const id = evaluationIdFor(a.case_id, actor.uid, a.revision)
  const running = opening.get(id) ?? withTimeout(createOrRead(actor, a, c), 30_000).finally(() => opening.delete(id))
  opening.set(id, running)
  return running
}

async function createOrRead(actor: UserProfile, a: Assignment, c: Case): Promise<Evaluation> {
  const id = evaluationIdFor(a.case_id, actor.uid, a.revision)
  if (a.status === 'in_progress' || a.status === 'submitted') {
    const existing = await getEvaluation(id)
    if (!existing) throw new Error('No se encontró la evaluación de esta asignación.')
    return existing
  }
  if (a.status === 'withdrawn') throw new Error('Esta asignación fue retirada.')
  // Si la revisión anterior nunca se inició, las reglas niegan leer su id: equivale a que no existe.
  const previous = a.revision > 1
    ? await getEvaluation(evaluationIdFor(a.case_id, actor.uid, a.revision - 1)).catch((e: unknown) => { if (isDenied(e)) return null; throw e })
    : null
  const draft: Evaluation = {
    evaluation_id: id, case_id: a.case_id, campaign_id: a.campaign_id, video_id: a.video_id, rater_uid: actor.uid, rater_code: a.rater_code,
    revision: a.revision, video_sha256: c.video_sha256, csv_sha256: c.csv_sha256, segmentation_revision: c.segmentation_revision,
    catalog_version: c.catalog_version, guidance_version: GUIDANCE_VERSION, scoring_version: SCORING_VERSION,
    decisions: previous?.decisions ?? {}, evidence: previous?.evidence ?? {}, notes: previous?.notes ?? {},
    status: 'draft', seq: 0, active_sec: 0, application_version: APP_VERSION, audit_ref: null,
  }
  const begin = async (started: boolean) => {
    const batch = writeBatch(db)
    batch.set(ref('evaluations', id), { ...draft, created_at: serverTimestamp(), updated_at: serverTimestamp() })
    batch.update(ref('assignments', a.assignment_id), { status: 'in_progress', updated_at: serverTimestamp() })
    if (!started) batch.update(ref('cases', c.case_id), { started: true, updated_at: serverTimestamp() })
    await batch.commit()
  }
  try {
    await begin(c.started)
  } catch (e) {
    // Otro evaluador pudo iniciar el mismo caso un instante antes.
    if (c.started || !isDenied(e) || !(await getOne<Case>('cases', c.case_id))?.started) throw e
    await begin(true)
  }
  return draft
}

export function evaluationTransport(evaluationId: string, meter: ActivityMeter): Transport {
  return {
    transact: async (decide) => {
      let counted = 0
      const read = await runTransaction(db, async (tx) => {
        counted = 0
        const target = ref('evaluations', evaluationId)
        const snap = await tx.get(target)
        const server = snap.data() as Evaluation | undefined
        if (!server || server.status !== 'draft') throw new Error('Esta evaluación ya fue enviada y no admite cambios.')
        const patch = decide(server)
        if (patch) {
          counted = meter.pending()
          const update: Record<string, FieldValue | string | number> = { seq: server.seq + 1, active_sec: server.active_sec + counted, updated_at: serverTimestamp() }
          for (const { field, key, value } of patch) update[`${field}.${key}`] = value ?? deleteField()
          tx.update(target, update as DocumentData)
        }
        return server
      })
      meter.confirm(counted)
      return read
    },
    isNetworkError,
    message: errorMessage,
  }
}

/** Avance visible para supervisión: solo el recuento, nunca las respuestas. */
export const reportProgress = (assignmentId: string, decided: number) =>
  updateDoc(ref('assignments', assignmentId), { decided, updated_at: serverTimestamp() })

export async function submitEvaluation(actor: UserProfile, a: Assignment, evaluationId: string, decided: number, meter: ActivityMeter): Promise<void> {
  // El recuento final va antes: al enviar solo cambia el estado.
  await reportProgress(a.assignment_id, decided)
  await runTransaction(db, async (tx) => {
    const target = ref('evaluations', evaluationId)
    const server = (await tx.get(target)).data() as Evaluation
    if (server.status !== 'draft') throw new Error('Esta evaluación ya fue enviada.')
    const audit_ref = audit(tx, actor, 'evaluation_submitted', target, a.campaign_id)
    tx.update(target, { status: 'submitted', submitted_at: serverTimestamp(), updated_at: serverTimestamp(), seq: server.seq + 1, active_sec: server.active_sec + meter.pending(), audit_ref })
    tx.update(ref('assignments', a.assignment_id), { status: 'submitted', updated_at: serverTimestamp() })
  })
}
