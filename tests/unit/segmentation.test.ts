import { describe, expect, test } from 'vitest'
import { parseCsv } from '../../src/domain/segmentation/csv.ts'
import { checkDuration, readSegmentation } from '../../src/domain/segmentation/index.ts'
import { normalizeAction } from '../../src/domain/segmentation/dianaCsv.ts'
import { HEADER, makeCsv, SHA } from './fixtures.ts'

const codes = (text: string, id = 'SYN_0001') => readSegmentation(text, id).issues.map((i) => i.code)
const row = (o: Record<string, string> = {}) => {
  const base: Record<string, string> = { source_id: 'SYN_0001', action: 'run', repeat_index: '1', start_sec: '1', end_sec: '3', segment_index: '1', proposal_id: 'p', revision: '1', tgmd_scoring: 'eligible', tgmd_scoring_reason: '', source_sha256: SHA, fps: '60' }
  return HEADER.split(',').map((h) => o[h] ?? base[h]).join(',')
}
const csv = (...rows: string[]) => [HEADER, ...rows].join('\n')

describe('lector CSV', () => {
  test('comillas, escapes, CRLF, BOM y saltos internos', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x ""y""","1,2"\r\n"l1\nl2",\r\n')).toEqual([['a', 'b'], ['x "y"', '1,2'], ['l1\nl2', '']])
  })
  test('rechaza comillas sin cerrar o mal puestas', () => {
    expect(() => parseCsv('a,"b')).toThrow()
    expect(() => parseCsv('a,b"c"')).toThrow()
    expect(() => parseCsv('"a"b,c')).toThrow()
  })
})

describe('contrato diana-seg.1', () => {
  test('lee una segmentación completa sin incidencias', () => {
    const { segmentation, issues } = readSegmentation(makeCsv(), 'SYN_0001')
    expect(issues).toEqual([])
    expect(segmentation).toMatchObject({ contract: 'diana-seg.1', revision: '3', video_sha256: SHA })
    expect(segmentation!.segments).toHaveLength(26)
  })
  test('acepta columnas nuevas y ausencia de las opcionales con advertencia', () => {
    const text = 'source_id,action,repeat_index,start_sec,end_sec,segment_index,revision,extra\nSYN_0001,run,1,1,3,1,2,zz'
    const { segmentation, issues } = readSegmentation(text, 'SYN_0001')
    expect(segmentation!.video_sha256).toBeNull()
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(issues.map((i) => i.code)).toEqual(expect.arrayContaining(['hash_absent', 'fps_absent']))
  })
  test('normaliza la escritura de las acciones sin adivinar sinónimos', () => {
    expect(normalizeAction(' Horizontal-Jump ')).toBe('horizontal_jump')
    expect(normalizeAction('correr')).toBeNull()
  })
  test.each([
    ['source_mismatch', csv(row({ source_id: 'OTRO' }))],
    ['action_unknown', csv(row({ action: 'fly' }))],
    ['row_duplicated', csv(row(), row())],
    ['repeat_duplicated', csv(row(), row({ segment_index: '2', start_sec: '5', end_sec: '7' }))],
    ['segment_index_duplicated', csv(row(), row({ repeat_index: '2', start_sec: '5', end_sec: '7' }))],
    ['interval_invalid', csv(row({ start_sec: '-1' }))],
    ['interval_invalid', csv(row({ start_sec: '3', end_sec: '3' }))],
    ['interval_invalid', csv(row({ start_sec: '4', end_sec: '3' }))],
    ['overlap', csv(row(), row({ repeat_index: '2', segment_index: '2', start_sec: '2', end_sec: '5' }))],
    ['hash_invalid', csv(row({ source_sha256: 'xyz' }))],
    ['hash_inconsistent', csv(row(), row({ repeat_index: '2', segment_index: '2', start_sec: '5', end_sec: '7', source_sha256: 'b'.repeat(64) }))],
    ['revision_inconsistent', csv(row(), row({ repeat_index: '2', segment_index: '2', start_sec: '5', end_sec: '7', revision: '9' }))],
    ['fps_invalid', csv(row({ fps: '0' }))],
    ['eligibility_unknown', csv(row({ tgmd_scoring: 'maybe' }))],
    ['contract_unknown', 'a,b\n1,2'],
    ['columns_duplicated', `${HEADER},fps\n${row()},60`],
    ['row_malformed', `${HEADER}\nuno,dos`],
    ['empty', HEADER],
    ['empty', ''],
  ])('error bloqueante %s', (code, text) => {
    const result = readSegmentation(text, 'SYN_0001')
    expect(result.segmentation).toBeNull()
    expect(result.issues.filter((i) => i.severity === 'error').map((i) => i.code)).toContain(code)
  })
  test('lo incompleto es advertencia, no error', () => {
    expect(readSegmentation(makeCsv('SYN_0001', { hop: 0, run: 1, kick: 3 }), 'SYN_0001').segmentation).not.toBeNull()
    expect(codes(makeCsv('SYN_0001', { hop: 0, run: 1, kick: 3 }))).toEqual(['attempts_missing', 'skill_absent', 'attempts_extra'])
  })
  test('intervalos más allá de la duración', () => {
    const { segmentation } = readSegmentation(makeCsv(), 'SYN_0001')
    expect(checkDuration(segmentation!.segments, 265)).toEqual([])
    expect(checkDuration(segmentation!.segments, 250)).toHaveLength(2)
  })
})
