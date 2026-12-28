import { CsvError, parseCsv } from './csv.ts'
import { dianaCsvAdapter, REQUIRED_COLUMNS } from './dianaCsv.ts'
import type { ParseResult, Segmentation, SegmentationAdapter, SegmentationIssue } from './types.ts'

export type { ParseResult, Segmentation, SegmentationIssue } from './types.ts'

const ADAPTERS: readonly SegmentationAdapter[] = [dianaCsvAdapter]

const fail = (code: SegmentationIssue['code'], message: string, row?: number): ParseResult => ({
  segmentation: null,
  issues: [{ code, severity: 'error', message, row }],
})

/** Convierte el texto de un CSV en una segmentación validada. No lanza. */
export function readSegmentation(text: string, sourceId: string): ParseResult {
  let table: string[][]
  try {
    table = parseCsv(text)
  } catch (e) {
    if (e instanceof CsvError) return fail('row_malformed', e.message)
    throw e
  }
  if (table.length === 0) return fail('empty', 'El CSV está vacío.')
  const [header, ...body] = table
  if (new Set(header).size !== header.length) return fail('columns_duplicated', 'El CSV tiene columnas repetidas.')
  const adapter = ADAPTERS.find((a) => a.matches(header))
  if (!adapter) {
    const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c))
    return fail('contract_unknown', `Formato de segmentación no reconocido. Faltan columnas: ${missing.join(', ')}.`)
  }
  const bad = body.findIndex((r) => r.length !== header.length)
  if (bad >= 0) return fail('row_malformed', `La fila ${bad + 2} tiene ${body[bad].length} celdas y se esperaban ${header.length}.`, bad + 2)
  return adapter.parse(body.map((r) => Object.fromEntries(header.map((name, i) => [name, r[i]]))), sourceId)
}

/** Comprobación que necesita la duración real del video, conocida al abrirlo. */
export function checkDuration(segments: Segmentation['segments'], duration: number): SegmentationIssue[] {
  return segments
    .filter((s) => s.end > duration + 0.1)
    .map((s) => ({
      code: 'interval_beyond_duration', severity: 'error',
      message: `El segmento ${s.id} termina en ${s.end.toFixed(2)} s y el video dura ${duration.toFixed(2)} s.`,
    }))
}
