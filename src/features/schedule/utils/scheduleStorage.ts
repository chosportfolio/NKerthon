import { currentAcademicTerm, isAcademicTerm } from '../constants/academicTerms'
import type { ScheduleCourse } from '../types/schedule'

type StoredCourse = Omit<ScheduleCourse, 'term'> & { term?: string }

export const getScheduleStorageKey = (userId: number) => `campus-schedule-${userId}`

export function loadScheduleCourses(userId: number) {
  const savedCourses = localStorage.getItem(getScheduleStorageKey(userId))
  if (!savedCourses) return [] as ScheduleCourse[]

  try {
    const parsedCourses = JSON.parse(savedCourses) as StoredCourse[]
    const legacyMapping = JSON.parse(localStorage.getItem(`campus-semester-mapping-${userId}`) ?? '{}') as Record<string, string>

    return parsedCourses.filter(course => !course.id.startsWith('sample-')).map((course): ScheduleCourse => {
      const mappedTerm = course.term ? legacyMapping[course.term] : undefined
      const term = isAcademicTerm(course.term)
        ? course.term
        : isAcademicTerm(course.sourceSemester)
          ? course.sourceSemester
          : isAcademicTerm(mappedTerm)
            ? mappedTerm
            : currentAcademicTerm
      return { ...course, term }
    })
  } catch {
    return [] as ScheduleCourse[]
  }
}
