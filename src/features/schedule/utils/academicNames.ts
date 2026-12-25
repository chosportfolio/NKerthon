export const normalizeName = (name: string) => name.normalize('NFKC').replace(/[\s·・()]/g, '').toLowerCase()

export function hasCourseName(value: unknown): value is string {
  return typeof value === 'string' && /[^\s\p{Cf}]/u.test(value)
}

export function departmentName(department: string) {
  // 2018년 학점표의 중복 표기
  return department.replace(/^조형예술학과조형예술학과$/, '조형예술학과')
}

export function normalizeDepartment(department: string) {
  return departmentName(normalizeName(department)).replace(/(학과|학?전공)$/u, '')
}
