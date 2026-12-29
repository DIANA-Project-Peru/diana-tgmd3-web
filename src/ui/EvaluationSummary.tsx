import { getCatalog, slotKey, SUBTEST_LABEL, SUBTESTS } from '../domain/tgmd3/catalog.ts'
import { TRIAL_KEYS, type DecisionMap, type SkillId, type TrialKey } from '../domain/tgmd3/types.ts'
import type { Case } from '../domain/model.ts'
import { scoreCase } from '../domain/cases/score.ts'
import { DataTable } from './DataTable.tsx'

interface Props {
  value: Case
  decisions: DecisionMap
  /** Los puntajes se ocultan al evaluador hasta que envía. */
  showScores: boolean
  onOpen?: (skill: SkillId) => void
}

const CAUSE: Record<string, string> = { unscored: 'pendiente', not_observable: 'criterio no observable', attempt_missing: 'intento ausente', skill_not_administered: 'no administrada' }

export function EvaluationSummary({ value: c, decisions, showScores, onOpen }: Props) {
  const result = scoreCase(c, decisions)
  const skills = getCatalog(c.catalog_version).skills
  const cell = (skill: (typeof skills)[number], trial: TrialKey) => {
    const s = c.selection[skill.id]
    if (s.status === 'not_administered') return 'No administrada'
    if (!s[trial]) return 'Ausente'
    const values = skill.criteria.map((x) => decisions[slotKey(x.id, trial)])
    const no = values.filter((v) => v?.startsWith('NO:')).length
    return `${values.filter(Boolean).length}/${values.length}${no > 0 ? ` · ${no} no obs.` : ''}`
  }
  return (
    <DataTable>
      <thead><tr><th>Habilidad</th><th>Intento 1</th><th>Intento 2</th>{showScores && <th className="num">Puntaje bruto</th>}<th>Estado</th></tr></thead>
      {SUBTESTS.map((subtest) => (
        <tbody key={subtest}>
          <tr className="group-row"><th colSpan={showScores ? 5 : 4}>{SUBTEST_LABEL[subtest]}</th></tr>
          {skills.filter((s) => s.subtest === subtest).map((skill) => {
            const r = result.skills.find((x) => x.skill === skill.id)!
            const causes = [...new Set(r.missing.map((m) => CAUSE[m.cause]))]
            return (
              <tr key={skill.id}>
                <td>{onOpen ? <button type="button" className="link" onClick={() => onOpen(skill.id)}>{skill.name_es}</button> : skill.name_es}</td>
                {TRIAL_KEYS.map((t) => <td key={t}>{cell(skill, t)}</td>)}
                {showScores && <td className="num">{r.raw === null ? 'No computable' : `${r.raw} / ${r.max}`}</td>}
                <td>{causes.length === 0 ? 'Completa' : causes.join(', ')}</td>
              </tr>
            )
          })}
          {showScores && (
            <tr className="total"><td colSpan={3}>{SUBTEST_LABEL[subtest]}</td><td className="num">{result.subtests[subtest].raw ?? '—'} / {result.subtests[subtest].max}</td><td>{result.subtests[subtest].raw === null ? 'No computable' : ''}</td></tr>
          )}
        </tbody>
      ))}
      {showScores && <tfoot><tr className="total"><td colSpan={3}>Total bruto</td><td className="num" data-testid="total">{result.total.raw ?? '—'} / {result.total.max}</td><td>{result.computable ? '' : 'No computable'}</td></tr></tfoot>}
    </DataTable>
  )
}
