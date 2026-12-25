import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { departmentsForYear, getGraduationRequirement, inferAdmissionYear } from '../src/features/schedule/constants/graduationRequirements.ts'
import { graduationRequirementData } from '../src/features/schedule/data/graduationRequirementData.ts'
import { auditGraduation } from '../src/features/schedule/services/graduationAudit.ts'
import { applyHandbookMajors } from '../src/features/schedule/services/handbookMajors.ts'
import { getRequiredMajorCourses } from '../src/features/schedule/services/requiredMajorCourses.ts'
import { getEarnedCourses } from '../src/features/schedule/utils/earnedCredits.ts'

const computer = getGraduationRequirement('컴퓨터공학과', 2026)
const required = [{ id: 'CS01', name: '자료구조', handbookPage: 1 }]
const major = { category: 'major', detail: '전필', name: '자료 구조', credits: 3, grade: 'P' }
const liberal = (detail, liberalArea, credits, name = liberalArea) =>
  ({ category: 'liberal', detail, liberalArea, name, credits, grade: 'A0' })
const complete = [
  major,
  { ...major, detail: '전선', name: '전선 합계', credits: 63 },
  { ...major, category: 'other', name: '기타 합계', credits: 35 },
  liberal('기초', '글쓰기', 2, '창의글쓰기'),
  liberal('기초', '발표와토론', 2, '비판적사고와토론'),
  liberal('기초', '외국어기초', 2, 'KUGEP 1'),
  liberal('기초', '외국어기초', 2, 'KUGEP2'),
  liberal('기초', '인문기초', 2),
  liberal('기초', '과학기초', 2),
  liberal('기초', 'AI/데이터', 2, '프로그래밍의기초'),
  ...['인간과문화', '인간과사회', '과학과기술', '융복합'].map(area => liberal('심화', area, 2)),
  liberal('소양', '인성', 1, '성신의대학생활지도'),
  liberal('소양', '인성', 2),
  liberal('소양', '실무', 2, '취업전략수립및역량개발1'),
  liberal('소양', '실무', 2),
  liberal('소양', '실기', 2),
]

test('입학연도 미상과 불완전한 학점표를 다른 학년도나 학과로 대체하지 않는다', () => {
  assert.equal(inferAdmissionYear('202600001'), 2026)
  assert.equal(inferAdmissionYear('201612345'), 0)
  assert.equal(inferAdmissionYear(''), 0)
  assert.equal(getGraduationRequirement('의예과', 2024).graduation, 243)
  assert.equal(getGraduationRequirement('정보', 2026), null)
  assert.equal(getGraduationRequirement('동화･한국어문화학과', 2026).department, '동화·한국어문화학과')
  assert.equal(getGraduationRequirement('조형예술학과', 2018).department, '조형예술학과')
  assert.ok(departmentsForYear(2018).includes('소프트웨어전공'))
  assert.ok(!departmentsForYear(2018).includes('컴퓨터공학과'))
  assert.ok(departmentsForYear(2024).includes('의예과'))
  assert.equal(getGraduationRequirement('컴퓨터공학과', 2017).liberalCulture, 18)
  assert.equal(getGraduationRequirement('간호학과', 2025).liberal, 25)
  assert.equal(getGraduationRequirement('간호학과', 2026).liberal, 29)
  assert.equal(getGraduationRequirement('바이오의약학과', 2023).liberal, 38)
  assert.equal(getGraduationRequirement('바이오의약학전공', 2020).liberal, 39)
  for (const row of graduationRequirementData) {
    const result = getGraduationRequirement(row.department, row.year)
    if (!row.graduation) assert.equal(result, null)
    else {
      assert.equal(result.graduation, row.graduation)
      assert.equal(result.year, row.year)
      assert.ok(result.liberalBasic + result.liberalAdvanced + result.liberalCulture <= result.liberal)
    }
  }
})

test('학사요람에서 학과와 연도가 일치하고 전필 합계가 맞는 명단과 공통과목만 반영한다', () => {
  const index = {}
  applyHandbookMajors(index, readFileSync('chatbot/kku_data/extra/yoram.jsonl', 'utf8'))
  const courses = getRequiredMajorCourses(index, '사회복지학과', 2026, 12)
  assert.equal(courses.length, 4)
  assert.ok(courses.every(c => c.handbookPage === 75))
  assert.ok(courses.some(c => c.id === 'BVHH15982' && c.name === '사회복지학개론'))
  const design = getRequiredMajorCourses(index, '조형예술학과', 2026, 2)
  assert.equal(design.length, 1)
  assert.equal(design[0].id, 'BWAA58115')
  assert.ok(design[0].requiresCertificate)
  assert.equal(getRequiredMajorCourses(index, '창업경영전공', 2026, 12).length, 4)
  const partial = { '컴퓨터공': { 2026: [{ name: '참고용' }] } }
  const doc = { id: 'yoram-2026-001', metadata: { dept: '컴퓨터공학과', year: 2026, pages: [1] } }
  for (const text of ['전필 NDGE15060 자료구조 2(2)', '전필 NDGE15060 자료구조 3(3)\n※ 전필 1과목 선택']) {
    applyHandbookMajors(partial, JSON.stringify({ ...doc, text }))
    assert.equal(getRequiredMajorCourses(partial, '컴퓨터공학과', 2026, 3)[0].name, '참고용')
  }
})

test('같은 이름이라도 다른 학수번호, 다른 이수 구분, F와 미입력은 전필 이수로 판정하지 않는다', () => {
  const check = course => auditGraduation([course], computer, required).completedMajorIds.has('CS01')
  assert.ok(check(major))
  assert.ok(check({ ...major, subjectCode: ' cs01 ', name: '변경된 과목명' }))
  assert.ok(!check({ ...major, subjectCode: 'CS02' }))
  assert.ok(!check({ ...major, category: 'liberal' }))
  assert.ok(!check({ ...major, grade: 'F' }))
  assert.ok(!check({ ...major, grade: undefined }))
})

test('다전공에서는 단일전공 전선 목표를 중복 요구하지 않고 주전공과 다전공의 미달을 따로 확인한다', () => {
  const programs = {multiple: {year: 2026, department: '경영학과'}}
  const audit = (primary, multiple) => auditGraduation([
    major, {...major, name: '주전공 전선', detail: '전선', credits: primary - 3},
    {...major, name: '다전공 전선', category: 'multiple', detail: '전선', credits: multiple},
    {...major, name: '기타', category: 'other', credits: 101 - primary - multiple},
    ...complete.filter(course => course.category === 'liberal'),
  ], computer, required, null, programs)
  assert.equal(audit(40, 45).totalCredits, 132)
  assert.equal(audit(40, 45).creditReady, true)
  assert.equal(audit(40, 45).allReady, true)
  assert.equal(audit(42, 45).primary.remaining, 0)
  assert.equal(audit(39, 46).creditReady, false)
  assert.equal(audit(39, 46).primary.remaining, 1)
  assert.equal(audit(41, 44).creditReady, false)
  assert.equal(audit(41, 44).additionalProgress[0].remaining, 1)
  assert.equal(audit(41, 44).allReady, false)
  const missing = auditGraduation([
    ...complete.filter(course => course.category === 'liberal'),
    {...major, name: '주전공 전선', detail: '전선', credits: 40},
    {...major, name: '다전공 전선', category: 'multiple', detail: '전선', credits: 45},
    {...major, name: '기타', category: 'other', credits: 16},
  ], computer, required, null, programs)
  assert.equal(missing.creditReady, true)
  assert.equal(missing.primary.checklist.remaining, 1)
  assert.equal(missing.allReady, false)
})

test('총학점이 같아도 교양 필수과목 누락, 심화 영역 편중, 참고용 전필이면 충족 표시를 보류한다', () => {
  const result = auditGraduation(complete, computer, required)
  assert.equal(result.totalCredits, 132)
  assert.equal(result.allReady, true)
  const missing = complete.map(c => c.name === 'KUGEP 1' ? { ...c, name: 'KUGEP2' } : c)
  missing.push({ ...major, name: 'KUGEP1' })
  const narrow = complete.map(c => c.detail === '심화' ? { ...c, liberalArea: '인간과문화' } : c)
  const wrongCode = complete.map(c => c.name === '창의글쓰기' ? { ...c, subjectCode: 'OTHER' } : c)
  for (const audit of [
    auditGraduation(missing, computer, required),
    auditGraduation(narrow, computer, required),
    auditGraduation(wrongCode, computer, required),
    auditGraduation(complete, computer, []),
    auditGraduation(complete, computer, [{ ...required[0], handbookPage: undefined }]),
    auditGraduation(complete, computer, [{ ...required[0], requiresCertificate: true }]),
    auditGraduation(complete, getGraduationRequirement('컴퓨터공학과', 2025), required),
  ]) {
    assert.equal(audit.creditReady, true)
    assert.equal(audit.allReady, false)
  }
  assert.ok(auditGraduation(complete, { ...computer, majorRequired: 0 }, []).allReady)
})

test('학수번호가 같은 합격 과목은 한 번만 계산하고 직접 입력 과목은 이름만으로 합치지 않는다', () => {
  const result = getEarnedCourses([
    { ...major, subjectCode: 'CS01', term: '2026-1', credits: 2 },
    { ...major, subjectCode: 'cs01', term: '2025-1' },
    { ...major, grade: 'F' }, { ...major, grade: undefined }, major, major,
  ])
  assert.equal(result.credits, 8)
  assert.deepEqual([...result.repeated], ['CS01'])
})
