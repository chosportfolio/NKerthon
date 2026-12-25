import assert from 'node:assert/strict'
import test from 'node:test'
import {
  academicTermsFor, compareAcademicTerms, formatAcademicTerm, isAcademicTerm, seasonalTermFor,
} from '../src/features/schedule/constants/academicTerms.ts'
import { calculateGpa, coursesForGradeTerm, getEarnedCourses } from '../src/features/schedule/utils/earnedCredits.ts'

test('시간표는 학번의 입학연도 1학기부터 올해 동계까지 수강 순서로 표시한다', () => {
  const terms = academicTermsFor('202400001', 2026)
  assert.equal(terms.length, 12)
  assert.deepEqual(terms.slice(0, 5).map(formatAcademicTerm), [
    '2024년 1학기', '2024년 하계 계절학기', '2024년 2학기', '2024년 동계 계절학기', '2025년 1학기',
  ])
  assert.equal(terms.at(-1), '2026-winter')
  assert.deepEqual(terms.toReversed().sort(compareAcademicTerms), terms)
  assert.ok(terms.every(isAcademicTerm))
  for (const invalid of [null, '2024-3', '2024-other', '2024-summer-1']) assert.equal(isAcademicTerm(invalid), false)
  assert.deepEqual(academicTermsFor('202600001', 2026), terms.slice(-4))
  assert.equal(academicTermsFor('202700001', 2027)[0], '2027-1')
  assert.equal(academicTermsFor('', 2026)[0], '2017-1')
})

test('기타학기는 연도별 하계·동계를 한 탭에 모으고 원래 학기와 성적 입력 대상을 유지한다', () => {
  const summer = { id: 's', term: '2024-summer', name: '수학', credits: 3 }
  const winter = { id: 'w', term: '2025-winter', name: '영어', credits: 3, grade: 'A0' }
  const regular = { id: 'r', term: '2024-2', name: '과학', credits: 2, grade: 'P' }
  const courses = [winter, regular, summer]
  for (const term of ['2024-summer', '2025-winter', '2026-summer']) {
    const rows = coursesForGradeTerm(courses, term)
    assert.deepEqual(rows, [summer, winter])
    assert.equal(rows[0], summer)
    assert.equal(getEarnedCourses(rows).credits, 3)
  }
  assert.deepEqual(coursesForGradeTerm(courses, '2024-2'), [regular])
  assert.deepEqual(coursesForGradeTerm(courses, '2024-1'), [])
  assert.deepEqual(courses.map(c => c.term), ['2025-winter', '2024-2', '2024-summer'])
  const graded = courses.map(c => c.id === 's' ? { ...c, grade: 'B0' } : c)
  assert.equal(calculateGpa(coursesForGradeTerm(graded, '2024-summer')), '3.50')
  assert.equal(getEarnedCourses(graded).credits, 8)
  assert.equal(seasonalTermFor('2024-1'), '2024-summer')
  assert.equal(seasonalTermFor('2025-2'), '2025-winter')
  assert.equal(seasonalTermFor('2024-winter'), '2024-winter')
})

test('재수강 동점이면 하계 다음 2학기, 2학기 다음 동계 순으로 최근 성적만 누적한다', () => {
  const terms = academicTermsFor('202400001', 2025)
  for (let i = 1; i < terms.length; i++) {
    const pair = [terms[i], terms[i - 1]].map(term => ({ name: '웹', term, grade: 'A0', credits: 3 }))
    for (const rows of [pair, pair.toReversed()]) {
      const result = getEarnedCourses(rows)
      assert.equal(result.credits, 3)
      assert.equal(result.counted[0].term, terms[i])
    }
  }
})
