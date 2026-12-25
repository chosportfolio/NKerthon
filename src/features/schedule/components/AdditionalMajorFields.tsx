import { ArrowUpRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { categoryLabels, type AdditionalMajorCategory } from '../constants/academicTerms'
import { admissionYears, departmentsForYear, getGraduationRequirement } from '../constants/graduationRequirements'
import { handbookSources } from '../data/programUpdates'
import type { AdditionalMajorProgress } from '../services/graduationAudit'
import { normalizeDepartment } from '../utils/academicNames'
import type { ProgramChoice } from '../utils/curriculum'

type Props = {
  major: AdditionalMajorProgress
  defaultYear: number
  taken: Set<string>
  disabled?: boolean
  onChange: (category: AdditionalMajorCategory, program?: ProgramChoice) => void
  children?: ReactNode
}

export default function AdditionalMajorFields({ major, defaultYear, taken, disabled, onChange, children }: Props) {
  const { category, program, active, credits, required, elective, target, remaining, selection } = major
  const label = categoryLabels[category]
  const [draftYear, setDraftYear] = useState<number>()
  const year = draftYear ?? program?.year ?? defaultYear
  const departments = departmentsForYear(year, category)
  const source = handbookSources[year]
  const page = category === 'minor' && year < 2025 ? source.primary?.minorPage : source.page
  const pending = program && year !== program.year
  const showTarget = !pending && target !== null

  function changeYear(next: number) {
    const rule = program && getGraduationRequirement(program.department, next)
    if (rule?.[category] && !taken.has(normalizeDepartment(rule.department))) {
      setDraftYear(undefined)
      onChange(category, { year: next, department: rule.department })
    } else {
      // 학과명이 달라진 연도는 새 학과를 고르기 전까지 저장된 선택을 보존한다.
      setDraftYear(next)
    }
  }

  return (
    <div className="additional-major">
      <div className="graduation-profile-row">
        <label>
          <span>{label} 학과</span>
          <select value={pending ? 'pending' : program?.department ?? ''} disabled={disabled || (!departments.length && !program)}
            onChange={event => {
              const department = event.target.value
              setDraftYear(department ? undefined : year)
              const semester = year === program?.year ? program.semester : undefined
              onChange(category, department ? { department, year, semester } : undefined)
            }}>
            {pending && <option value="pending" disabled>{departments.length ? '학과 선택' : '기준 미확인'}</option>}
            <option value="">{departments.length || program ? '선택 안 함' : '기준 미확인'}</option>
            {departments.map(name => <option key={name} disabled={taken.has(normalizeDepartment(name))}>{name}</option>)}
          </select>
        </label>
        <label>
          <span>선발 연도</span>
          <select aria-label={label + ' 선발 연도'} value={year} disabled={disabled}
            onChange={event => changeYear(Number(event.target.value))}>
            {admissionYears.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {selection && program && !pending && <div className="program-restriction">
        {selection.askSemester && <label>
          선발 학기
          <select aria-label={label + ' 선발 학기'} value={program.semester ?? ''} disabled={disabled}
            onChange={event => onChange(category, { ...program, semester: event.target.value === '1' ? 1 : 2 })}>
            <option value="" disabled>학기 선택</option>
            <option value="1">1학기</option>
            <option value="2">2학기</option>
          </select>
        </label>}
        <p role="status">{selection.blocked && <strong>{selection.askSemester && !program.semester ? '학기 확인' : '신청 제한'} · </strong>}{selection.message}
          {selection.blocked && ' 이 선택은 이수 기준에 적용하지 않았어요.'}</p>
        {selection.sources.map(source => <a className="graduation-source" href={source.url} key={source.url} target="_blank" rel="noopener noreferrer">
          {source.title} <ArrowUpRight size={13} aria-hidden="true"/>
        </a>)}
      </div>}
      <div aria-live="polite">
        {!departments.length ? <p>{year}년 요람에서 {label} 기준을 확인할 수 없어요.
          {pending && ' 기존 선택은 유지됩니다.'}</p>
          : pending ? <p>이 연도에 해당하는 학과를 선택하면 변경 사항이 저장돼요.</p>
          : program && target === null && !selection?.blocked && <p>선택한 학과의 이수 기준을 확인할 수 없어요.</p>}
        {active && <>
          <div className="graduation-progress-heading">
            <div>
              <strong>{showTarget ? (remaining ? remaining + '학점 남음' : '학점 충족') : label + ' 취득 학점'}</strong>
              <span>등록한 전필 {required}학점 · 전선 {elective}학점</span>
            </div>
            <b>{credits}<small>{showTarget && ' / ' + target}학점</small></b>
          </div>
          {showTarget && <>
            <div className="graduation-progress-track">
              <span style={{ width: Math.min(100, credits / target * 100) + '%' }} />
            </div>
            <a className="graduation-source" href={source.url} target="_blank" rel="noopener noreferrer">
              {year}학년도 요람 {page}{year === 2017 && '–504'}쪽 <ArrowUpRight size={13} aria-hidden="true"/>
            </a>
          </>}
        </>}
      </div>
      {showTarget && children}
    </div>
  )
}
