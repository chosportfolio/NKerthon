import { useEffect, useMemo, useState } from 'react'
import type { Transfer } from '../../../shared/api/campus'
import { getGraduationRequirement } from '../constants/graduationRequirements'
import type { ScheduleCourse } from '../types/schedule'
import type { Curriculum } from '../utils/curriculum'
import { auditGraduation } from './graduationAudit'
import { useProgramUpdates } from './useProgramUpdates'
import { getRequiredMajorCourses, type RequiredMajorIndex } from './requiredMajorCourses'

// 강의 검색, 성적 입력, 졸업 현황에서 같은 교육과정과 재수강 판정을 공유한다.
export function useGraduation(courses: ScheduleCourse[], stored: Curriculum, transfer: Transfer | null, active: boolean) {
  const { department, year, additional } = stored
  const updates = useProgramUpdates()
  const requirement = useMemo(() => active ? getGraduationRequirement(department, year, updates) : null,
    [active, department, year, updates])
  const [index, setIndex] = useState<RequiredMajorIndex | 'loading' | 'failed'>('loading')
  const needsMajors = Boolean(requirement && (requirement.majorRequired ||
    Object.values(additional ?? {}).some(choice => getGraduationRequirement(choice.department, choice.year)?.majorRequired)))
  useEffect(() => {
    if (!needsMajors || index !== 'loading') return
    let current = true
    import('virtual:required-majors')
      .then(module => { if (current) setIndex(module.default) })
      .catch(() => { if (current) setIndex('failed') })
    return () => { current = false }
  }, [needsMajors, index])

  const result = useMemo(() => {
    if (!requirement) return null
    const required = typeof index === 'object'
      ? getRequiredMajorCourses(index, requirement.department, requirement.year, requirement.majorRequired)
      : []
    const audit = auditGraduation(courses, requirement, required, transfer, additional, typeof index === 'object' ? index : undefined)
    return { requirement, required, audit }
  }, [courses, requirement, index, transfer, additional])

  const status = typeof index === 'object' || !needsMajors ? 'ready' : index
  return { stored, result, status, updates, retry: () => setIndex('loading') } as const
}

export type Graduation = ReturnType<typeof useGraduation>
