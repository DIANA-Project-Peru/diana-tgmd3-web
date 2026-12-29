import { SUBTEST_LABEL, SUBTESTS, type CatalogSkill } from '../domain/tgmd3/catalog.ts'
import type { SkillId } from '../domain/tgmd3/types.ts'
import { NAV_SKILL, SHORT_SKILL } from './format.ts'
import { Icon } from './Icon.tsx'

export interface SkillProgress { text: string; state: 'done' | 'todo' | 'none'; spoken: string }

interface Props {
  skills: readonly CatalogSkill[]
  active: SkillId
  compact: boolean
  /** null la oculta (p. ej., habilidades que no necesitan decisión). */
  progress: (skill: CatalogSkill) => SkillProgress | null
  onSelect: (id: SkillId) => void
  onToggle: () => void
}

/** Lista de habilidades de Explorer R1. Muestra cuántas decisiones hay, nunca el puntaje. */
export function SkillNavigator({ skills, active, compact, progress, onSelect, onToggle }: Props) {
  return (
    <div className="work-nav has-skills">
      <div className="nav-head"><h3>{compact ? 'Lista' : 'Habilidades'}</h3>
        <button type="button" className="icon-only" aria-expanded={!compact} aria-label={compact ? 'Ampliar la lista de habilidades' : 'Contraer la lista de habilidades'} title={compact ? 'Ampliar la lista' : 'Contraer la lista para ampliar el video'} onClick={onToggle}><Icon name="panel" /></button></div>
      <nav className="skills" aria-label="Habilidades">
        {SUBTESTS.map((subtest) => {
          const rows = skills.flatMap((skill, i) => { const p = skill.subtest === subtest ? progress(skill) : null; return p ? [{ skill, i, p }] : [] })
          return rows.length > 0 && [
            <h4 key={subtest}>{compact && subtest === 'ball_skills' ? 'Pelota' : SUBTEST_LABEL[subtest]}</h4>,
            ...rows.map(({ skill, i, p }) => (
              <button key={skill.id} type="button" title={skill.name_es} aria-current={skill.id === active ? 'step' : undefined} className={p.state} onClick={() => onSelect(skill.id)}>
                <span className="n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                <span className="name">{(compact ? SHORT_SKILL : NAV_SKILL)[skill.id]}</span>
                <b>{p.text}{p.state === 'done' && <Icon name="check" />}</b><span className="sr">{p.spoken}</span>
              </button>
            )),
          ]
        })}
      </nav>
    </div>
  )
}
