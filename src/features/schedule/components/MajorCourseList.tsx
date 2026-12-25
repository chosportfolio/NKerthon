import type { ReactNode } from 'react'
import type { MajorChecklist } from '../services/majorClassification'
import type { RequiredMajorCourse } from '../services/requiredMajorCourses'

type Props = {
  check: MajorChecklist
  grid: (items: RequiredMajorCourse[]) => ReactNode
}

export default function MajorCourseList({ check, grid }: Props) {
  const { missing, groups, completed } = check
  return (
    <div className="major-course-list">
      {missing.length > 0 && grid(missing)}
      {groups.map(group => <div className="major-choice" key={group.label}>
        <strong>{group.label} · {group.completed}/{group.count}과목</strong>
        <span>{group.remaining ? group.remaining + '과목 더 선택' : '선택 기준 충족'}</span>
        {group.remaining > 0 && grid(group.available)}
      </div>)}
      {completed.length > 0 && <details>
        <summary>이수한 과목 {completed.length}개</summary>
        {grid(completed)}
      </details>}
    </div>
  )
}
