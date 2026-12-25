import { ArrowUpRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { categoryLabels } from '../constants/academicTerms'
import { handbookSources } from '../data/programUpdates'
import type { AdditionalCourseCheck } from '../services/additionalMajorCourses'
import type { RequiredMajorCourse } from '../services/requiredMajorCourses'
import type { Graduation } from '../services/useGraduation'
import MajorCourseList from './MajorCourseList'

type Props = {
  check: AdditionalCourseCheck
  status: Graduation['status']
  retry: () => void
  grid: (items: RequiredMajorCourse[]) => ReactNode
}

export default function AdditionalCourseList({ check, status, retry, grid }: Props) {
  const { category, year, department, pages, remaining } = check
  const label = categoryLabels[category]
  const source = handbookSources[year]
  const mandatory = check.required && check.verified
  if (!check.hasRequirements) return <p>{year}학년도 {department} 교육과정표에 지정된 전필이 없어요.</p>
  if (status === 'loading') return <p role="status">{label} 전필 과목을 불러오고 있어요.</p>
  if (status === 'failed') return <p role="alert">{label} 전필을 불러오지 못했어요. <button type="button" onClick={retry}>다시 시도</button></p>
  if (!pages.length) return <p>{year}학년도 {department} 요람 전필 목록을 확인할 수 없어요. 학과에 이수 기준을 확인해 주세요.</p>

  return (
    <section className="additional-course-list" aria-label={label + ' ' + department + ' 전필 과목'}>
      <div className="additional-course-heading">
        <h4>{label} 전필{!mandatory && ' · 참고'}</h4>
        <b>{mandatory ? '남은 전필' : '미이수'} {remaining}과목</b>
      </div>
      {check.reviewNote ? <p>{check.reviewNote}</p> : mandatory
        ? <p>{check.departmentNotice ? '학과 지침' : '요람 학점표'}에 따라 {label} 학점에 전필을 포함해야 해요.</p>
        : <p>학과 전필표와 대조한 목록이에요. 별도 지침이 없으면 {label}은 전필·전선 구분 없이 이수할 수 있어요.</p>}
      {check.replacements.length > 0 && <div className="department-substitution">
        <strong>전선 대체 확인 · {check.replacements.length}과목</strong>
        <p>주전공에서 이미 이수한 전필 · {check.replacements.map(item => item.name).join(', ')}</p>
        <p>경영학과 전선으로 대체하는 절차를 확인해 주세요.</p>
        {check.candidatesForReplacement.length > 0 && <p>대체 후보 · {check.candidatesForReplacement.map(c => c.name).join(', ')}</p>}
      </div>}
      <MajorCourseList check={check} grid={grid} />
      <a className="graduation-source" href={source.url} target="_blank" rel="noopener noreferrer">
        {year}학년도 교육과정표 {pages.join(', ')}쪽 <ArrowUpRight size={13} aria-hidden="true"/>
      </a>
      {check.departmentNotice && <a className="graduation-source" href={check.departmentNotice} target="_blank" rel="noopener noreferrer">
        {year}학년도 {department} {label} 안내 <ArrowUpRight size={13} aria-hidden="true"/>
      </a>}
    </section>
  )
}
