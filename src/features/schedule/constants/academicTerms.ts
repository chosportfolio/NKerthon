import type { AcademicTerm, CourseCategory, RegularTerm, SeasonalTerm } from '../types/schedule.ts'

// 의학과 내과학실습 등 6학점을 초과하는 과목도 직접 입력할 수 있다.
export const creditOptions = Array.from({ length: 12 }, (_, i) => i + 1)

export const categoryLabels = {
  major: '주전공',
  multiple: '다전공',
  minor: '부전공',
  liberal: '교양',
  other: '기타',
} satisfies Record<CourseCategory, string>

export const additionalMajorCategories = ['multiple', 'minor'] as const
export type AdditionalMajorCategory = typeof additionalMajorCategories[number]
const majorDetails = ['전필', '전선']
export const detailOptions = {
  major: majorDetails,
  multiple: majorDetails,
  minor: majorDetails,
  liberal: ['기초', '심화', '소양'],
  other: ['자선', '교직', '이러닝', '일선'],
} satisfies Record<CourseCategory, string[]>

// 주전공·다전공·부전공 사이에서 옮겨도 기존 전필·전선 구분을 유지한다.
export function detailForCategory(category: CourseCategory, detail: string) {
  const options = detailOptions[category]
  return options.includes(detail) ? detail : options[0]
}

const semesters = ['1', 'summer', '2', 'winter'] as const
const labels = { '1': '1학기', summer: '하계 계절학기', '2': '2학기', winter: '동계 계절학기' }

// 졸업 기준 설정과 무관하게 프로필 학번에서 시간표 시작 연도를 읽는다.
export function academicTermsFor(studentNumber: string, currentYear = new Date().getFullYear()): AcademicTerm[] {
  const startYear = Number(studentNumber.match(/^20\d{2}/)?.[0] ?? 2017)
  return Array.from({ length: Math.max(1, currentYear - startYear + 1) }, (_, i) => startYear + i)
    .flatMap(year => semesters.map(semester => `${year}-${semester}` as const))
}

export function isAcademicTerm(value: unknown): value is AcademicTerm {
  return typeof value === 'string' && /^20\d{2}-(?:1|2|summer|winter)$/.test(value)
}

export function isSeasonalTerm(term: AcademicTerm): term is SeasonalTerm {
  return term.endsWith('-summer') || term.endsWith('-winter')
}

export function seasonalTermFor(term: AcademicTerm): SeasonalTerm {
  if (isSeasonalTerm(term)) return term
  return `${Number(term.slice(0, 4))}-${term.endsWith('-1') ? 'summer' : 'winter'}`
}

function semesterOf(term: AcademicTerm) {
  return term.split('-')[1] as typeof semesters[number]
}

export function compareAcademicTerms(a: AcademicTerm, b: AcademicTerm) {
  return Number(a.slice(0, 4)) - Number(b.slice(0, 4))
    || semesters.indexOf(semesterOf(a)) - semesters.indexOf(semesterOf(b))
}

export function termFor(date: Date): RegularTerm {
  const month = date.getMonth() + 1
  return `${date.getFullYear() - (month < 3 ? 1 : 0)}-${month >= 3 && month <= 8 ? 1 : 2}`
}
export const currentAcademicTerm = termFor(new Date())

export function formatAcademicTerm(term: AcademicTerm) {
  return `${term.slice(0, 4)}년 ${labels[semesterOf(term)]}`
}

