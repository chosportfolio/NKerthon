import { additionalMajorCategories, compareAcademicTerms, isSeasonalTerm } from '../constants/academicTerms.ts'
import type { AcademicTerm, CourseCategory, CourseGrade, ScheduleCourse } from '../types/schedule.ts'
import { hasCourseName, normalizeName } from './academicNames.ts'

export const gradePoints: Record<CourseGrade, number | null> = {
  'A+': 4.5, A0: 4, 'B+': 3.5, B0: 3, 'C+': 2.5,
  C0: 2, 'D+': 1.5, D0: 1, F: 0, P: null,
}

export function sumCredits(courses: ScheduleCourse[]) {
  return courses.reduce((sum, course) => sum + course.credits, 0)
}

// 기타학기는 표시할 때만 묶는다. 재수강 판정에는 각 수업의 실제 수강 학기를 사용한다.
export function coursesForGradeTerm(courses: ScheduleCourse[], term: AcademicTerm) {
  if (!isSeasonalTerm(term)) return courses.filter(course => course.term === term)
  return courses.filter(course => isSeasonalTerm(course.term))
    .sort((a, b) => compareAcademicTerms(a.term, b.term))
}

// P는 학점만 취득한다. 혼합 기록에서는 등급 합격 > P > F 순서로 한 건을 고른다.
const rank = (course: ScheduleCourse) => course.grade ? gradePoints[course.grade] ?? 0.5 : -1
const codeOf = (course: ScheduleCourse) => course.subjectCode?.trim().toUpperCase() || undefined

export function getEarnedCourses(courses: ScheduleCourse[], equivalentCodes?: ReadonlyMap<string, string>) {
  const graded = courses.filter(c => c.grade && hasCourseName(c.name))
  const codes = new Map<string,Set<string>>()
  for (const course of graded) {
    const code = codeOf(course)
    if (!code) continue
    const name = normalizeName(course.name ?? '')
    const set = codes.get(name) ?? new Set<string>()
    set.add(code)
    codes.set(name,set)
  }
  const groups = new Map<string,ScheduleCourse[]>()
  const counted: ScheduleCourse[] = []
  const repeated = new Set<string>()
  const excluded = new Map<ScheduleCourse,ScheduleCourse>()
  for (const course of graded) {
    const name = normalizeName(course.name ?? '')
    const candidates = codes.get(name)
    const code = codeOf(course) ?? (candidates?.size === 1 ? [...candidates][0] : undefined)
    if (!codeOf(course) && (!course.term || !name)) { counted.push(course); continue }
    const key = code ? equivalentCodes?.get(code) ?? code : 'name:' + name
    const rows = groups.get(key) ?? []
    rows.push(course)
    groups.set(key,rows)
  }
  for (const [key,rows] of groups) {
    if (rows.length === 1 || (rows.some(c => !codeOf(c)) && rows.every(c => c.term === rows[0].term))) {
      counted.push(...rows)
      continue
    }
    const best = rows.reduce((a,b) => rank(b) > rank(a)
      || (rank(b) === rank(a) && compareAcademicTerms(b.term, a.term) > 0) ? b : a)
    counted.push(best)
    repeated.add(key.startsWith('name:') ? best.name : key)
    for (const row of rows) if (row !== best) excluded.set(row,best)
  }
  const earned = counted.filter(course => course.grade !== 'F')
  return { earned, counted, excluded, credits: sumCredits(earned), repeated }
}

function gpaFor(counted: ScheduleCourse[], category?: CourseCategory) {
  let credits = 0, points = 0
  for (const course of counted) {
    if (!course.grade || course.grade === 'P' || (category && course.category !== category)) continue
    credits += course.credits
    points += (gradePoints[course.grade] ?? 0) * course.credits
  }
  return credits ? (points / credits).toFixed(2) : null
}

export function calculateGpa(courses: ScheduleCourse[], category?: CourseCategory | boolean) {
  return gpaFor(getEarnedCourses(courses).counted, category === true ? 'major' : category || undefined) ?? '0.00'
}

export function majorCreditBreakdown(earned: ScheduleCourse[], category: CourseCategory) {
  const accepted = earned.filter(course => course.category === category)
  return {
    credits: sumCredits(accepted),
    required: sumCredits(accepted.filter(course => course.detail === '전필')),
    elective: sumCredits(accepted.filter(course => course.detail === '전선')),
  }
}

export function summarizeGrades(courses: ScheduleCourse[], equivalentCodes?: ReadonlyMap<string, string>) {
  // 재수강 때 이수 구분이 바뀌어도 최고 성적을 받은 한 구분에만 반영한다.
  const records = getEarnedCourses(courses, equivalentCodes)
  const additionalMajors = additionalMajorCategories
    .filter(category => courses.some(course => course.category === category))
    .map(category => ({
      category,
      ...majorCreditBreakdown(records.earned, category),
      gpa: gpaFor(records.counted, category),
    }))
  return {
    ...records,
    gpa: gpaFor(records.counted) ?? '0.00',
    majorGpa: gpaFor(records.counted, 'major') ?? '0.00',
    additionalMajors,
  }
}
