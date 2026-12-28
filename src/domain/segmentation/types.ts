import type { CaseSegment } from '../model.ts'

export type IssueSeverity = 'error' | 'warning'

export type IssueCode =
  | 'csv_missing' | 'video_missing' | 'duplicate_file' | 'csv_too_large' | 'csv_unreadable' | 'file_changed'
  | 'contract_unknown' | 'columns_duplicated' | 'row_malformed' | 'empty'
  | 'source_mismatch' | 'action_unknown' | 'row_duplicated' | 'repeat_duplicated' | 'repeat_gap'
  | 'segment_index_invalid' | 'segment_index_duplicated'
  | 'interval_invalid' | 'interval_beyond_duration' | 'interval_short'
  | 'overlap' | 'overlap_other_skill'
  | 'revision_inconsistent' | 'hash_invalid' | 'hash_inconsistent' | 'hash_absent'
  | 'fps_invalid' | 'fps_inconsistent' | 'fps_absent' | 'eligibility_unknown'
  | 'skill_absent' | 'attempts_missing' | 'attempts_extra'

export interface SegmentationIssue {
  code: IssueCode
  /** `error` bloquea este video. `warning` permite trabajar y se muestra. */
  severity: IssueSeverity
  message: string
  row?: number
}

/** Resultado común de cualquier fuente de segmentación. */
export interface Segmentation {
  contract: string
  source_id: string
  revision: string
  /** null si la fuente no la declara: se calcula al registrar el caso. */
  video_sha256: string | null
  fps: number | null
  /** Orden temporal. */
  segments: CaseSegment[]
}

export interface ParseResult {
  segmentation: Segmentation | null
  issues: SegmentationIssue[]
}

/**
 * Una fuente de segmentación. Para admitir otra se añade un adaptador al
 * registro de `index.ts`; el motor TGMD-3 y la interfaz no cambian.
 */
export interface SegmentationAdapter {
  contract: string
  matches(header: readonly string[]): boolean
  parse(rows: readonly Record<string, string>[], sourceId: string): ParseResult
}
