import type { CatalogPayload, CatalogSemester } from '../types/courseCatalog.ts'
import { programFeed } from '../data/programUpdates.ts'
import { normalizeDepartment, normalizeName as normalize } from '../utils/academicNames.ts'

export type RequiredMajorCourse = {
  id: string
  name: string
  gradeYear: number
  offeredTerms: CatalogSemester[]
  handbookPage?: number
  credits?: number
  choice?: { label: string; count: number; elective: boolean }
  reviewNote?: string
  requiresCertificate?: boolean
}

export type RequiredMajorIndex = Record<string, Record<number, RequiredMajorCourse[]>>

// Vite에서 학기 순서대로 한 번만 집계한다. 같은 해의 분반은 학수번호 기준으로 합친다.
export function buildRequiredMajorIndex(catalogs: CatalogPayload[]) {
  const index: RequiredMajorIndex = Object.create(null)
  for (const { semester, courses } of catalogs) {
    const year = Number(semester.split('-')[0])
    for (const course of courses) {
      if (normalize(course.classification) !== '전필') continue
      const department = normalizeDepartment(course.department)
      const years = index[department] ??= {}
      const required = years[year] ??= []
      const id = course.subjectCode.trim() || normalize(course.name)
      const previous = required.find((item) => item.id === id)
      if (previous) {
        if (!previous.offeredTerms.includes(semester)) previous.offeredTerms.push(semester)
        continue
      }
      required.push({
        id,
        name: course.name.trim(),
        gradeYear: Number(course.gradeYear.match(/[1-4]/)?.[0]) || 0,
        offeredTerms: [semester],
      })
    }
  }
  for (const years of Object.values(index)) {
    for (const courses of Object.values(years)) {
      courses.sort((first, second) =>
        first.gradeYear - second.gradeYear
          || first.offeredTerms[0].localeCompare(second.offeredTerms[0])
          || first.name.localeCompare(second.name, 'ko'),
      )
    }
  }
  return index
}

export function getRequiredMajorCourses(index: RequiredMajorIndex, department: string, admissionYear: number, target: number) {
  if (target <= 0) return []
  const latest = programFeed?.books.find(book => book.year === admissionYear)?.courses[department]
  if (latest) return latest
  const key = normalizeDepartment(department)
  return Object.hasOwn(index, key) ? index[key][admissionYear] ?? [] : []
}
