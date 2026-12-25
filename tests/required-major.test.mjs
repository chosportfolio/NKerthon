import assert from 'node:assert/strict'
import test from 'node:test'
import { buildRequiredMajorIndex, getRequiredMajorCourses } from '../src/features/schedule/services/requiredMajorCourses.ts'

const course = {
  classification: '전필', department: '정보·통신학과', subjectCode: ' CS01 ', name: '자료구조', gradeYear: '2학년',
}

test('같은 학수번호의 분반을 합치고 학기와 학년 순서를 유지한다', () => {
  const index = buildRequiredMajorIndex([
    { semester: '2024-1', courses: [course, course, { ...course, subjectCode: 'X', classification: '전선' }] },
    { semester: '2024-2', courses: [
      { ...course, department: '정보통신전공' },
      { ...course, name: '입문', subjectCode: '', gradeYear: '1' },
      { ...course, name: '입 문', subjectCode: '', gradeYear: '1' },
    ] },
  ])
  assert.deepEqual(getRequiredMajorCourses(index, '정보 통신학과', 2024, 6), [
    { id: '입문', name: '입문', gradeYear: 1, offeredTerms: ['2024-2'] },
    { id: 'CS01', name: '자료구조', gradeYear: 2, offeredTerms: ['2024-1', '2024-2'] },
  ])
})

test('입학연도나 학과가 다르거나 전필 기준이 0이면 다른 과목을 표시하지 않는다', () => {
  const index = buildRequiredMajorIndex([
    { semester: '2022-1', courses: [course] },
    { semester: '2023-1', courses: [{ ...course, department: '다른학과' }] },
    { semester: '2024-1', courses: [course] },
  ])
  const lookup = (year, target = 3) => getRequiredMajorCourses(index, course.department, year, target)
  assert.deepEqual(lookup(2021), [])
  assert.deepEqual(lookup(2022)[0].offeredTerms, ['2022-1'])
  assert.deepEqual(lookup(2023), [])
  assert.deepEqual(lookup(2024, 0), [])
  assert.deepEqual(getRequiredMajorCourses(index, '미개설학과', 2024, 3), [])
})
