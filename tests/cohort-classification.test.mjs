import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { getGraduationRequirement } from '../src/features/schedule/constants/graduationRequirements.ts'
import { graduationRequirementData } from '../src/features/schedule/data/graduationRequirementData.ts'
import { auditGraduation } from '../src/features/schedule/services/graduationAudit.ts'
import { applyHandbookMajors } from '../src/features/schedule/services/handbookMajors.ts'
import { buildRequiredMajorIndex, getRequiredMajorCourses } from '../src/features/schedule/services/requiredMajorCourses.ts'
import { normalizeDepartment } from '../src/features/schedule/utils/academicNames.ts'
import { academicRecords } from '../server/academic-records.mjs'

const readCatalog = key => JSON.parse(readFileSync('public/course-catalog/' + key + '.json', 'utf8'))
const catalogs = readCatalog('manifest').semesters.map(({ key }) => readCatalog(key))
const index = buildRequiredMajorIndex(catalogs)
applyHandbookMajors(index, readFileSync('chatbot/kku_data/extra/yoram.jsonl', 'utf8'))
function curriculum(department, year) {
  const rule = getGraduationRequirement(department, year)
  const required = getRequiredMajorCourses(index, rule.department, year, rule.majorRequired)
  return { rule, required, audit: courses => auditGraduation(courses, rule, required) }
}
const record = ({ name, subjectCode, credits, classification }, term) =>
  ({ name, subjectCode, credits, term, category: 'major', detail: classification, grade: 'P' })
const offering = (term, code) => catalogs.find(c => c.semester === term).courses.find(c => c.subjectCode === code)

test('전체 학기 개설 강의를 입학연도별 요람과 대조해 검색과 졸업 계산을 검증한다', t => {
  const offerings = catalogs.map(({ semester, courses }) => ({
    semester, courses: courses.filter(c => ['전필', '전선'].includes(c.classification))
      .map(course => ({ course, department: normalizeDepartment(course.department) })),
  }))
  const changedCodes = new Set()
  const affected = new Set()
  for (const { year, department } of graduationRequirementData) {
    const { required, audit } = curriculum(department, year)
    const key = normalizeDepartment(department)
    const fixed = new Set(required.filter(c => !c.choice).map(c => c.id))
    if (year === 2020 && department === '패션디자인전공') {
      for (const code of ['BWEA63564','BWEA56033','BWEA65450']) fixed.add(code)
    }
    const bio = year === 2018 && department === '바이오의약학전공'
    const options = new Set(required.filter(c => c.choice).map(c => c.id))
    for (const { semester, courses } of offerings) {
      if (Number(semester.slice(0, 4)) < year) continue
      // 학부 공통 전필은 개설 학과명이 달라도 포함한다. 선택군은 별도로 전체 조합을 검사한다.
      const relevant = courses.filter(c => fixed.has(c.course.subjectCode) ||
        (c.department === key && !options.has(c.course.subjectCode))).map(c => c.course)
      if (!relevant.length) continue
      const result = audit(relevant.map(c => record(c, semester)))
      const unique = new Map(relevant.map(c => [c.subjectCode, c]))
      const expected = [...unique.values()].filter(c => fixed.has(c.subjectCode))
      const label = year + ' ' + department + ' ' + semester
      assert.equal(result.completedCount, expected.length, label)
      // 학과의 전필 변경 대상인 생리학1이 기존 생리학을 자동으로 대체하지는 않는다.
      const separateCredits = bio && unique.has('BVHB52447') && !unique.has('BVHB15928') ? 3 : 0
      assert.equal(result.majorRequired, expected.reduce((sum, c) => sum + c.credits, separateCredits), label)
      assert.equal(result.majorTotal, [...unique.values()].reduce((sum, c) => sum + c.credits, 0), label)
      for (const course of relevant) {
        if (bio && ['BVHB52447','BVHB57946','BVHB59760'].includes(course.subjectCode)) {
          assert.match(result.majorCourseNote(course), /변경|대체/, label)
          continue
        }
        const detail = fixed.has(course.subjectCode) ? '전필' : '전선'
        const note = detail === course.classification ? undefined : year + '학년도 요람 기준 ' + detail
        assert.equal(result.majorCourseNote(course), note, label + ' ' + course.subjectCode)
        if (note && detail === '전필') {
          changedCodes.add(course.subjectCode)
          affected.add(year + department)
        }
      }
    }
  }
  t.diagnostic('전선 개설 → 전필 반영 대상 ' + changedCodes.size + '개 학수번호 · ' + affected.size + '개 학과·입학연도 조합')
})

test('같은 컴퓨터공학과 세 과목이 24학번은 3/4, 25·26학번은 1/1이고 원래 이수기록은 유지된다', () => {
  const term = '2026-2'
  const rows = ['NDGE12263', 'NDGE11863', 'NDGE15060'].map(code => Object.freeze(record(offering(term, code), term)))
  const check = (year, courses) => curriculum('컴퓨터공학과', year).audit(courses)
  const before = check(2024, rows)
  assert.deepEqual([before.completedCount, before.majorCount, before.majorRequired, before.majorElective], [3, 4, 9, 0])
  assert.deepEqual(before.appliedAsRequired.map(c => c.name), ['컴퓨터구조', '데이터베이스'])
  assert.equal(before.majorCourseNote(rows[0]), '2024학년도 요람 기준 전필')
  assert.equal(before.majorCourseNote(offering(term, 'NDGE12263')), before.majorCourseNote(rows[0]))
  for (const year of [2025, 2026]) {
    const after = check(year, rows)
    assert.deepEqual([after.completedCount, after.majorCount, after.majorRequired, after.majorElective], [1, 1, 3, 6])
    assert.equal(after.majorCourseNote(rows[0]), undefined)
    const older = check(year, rows.map(c => ({ ...c, detail: '전필' })))
    assert.deepEqual(older.appliedAsElective.map(c => c.name), ['컴퓨터구조', '데이터베이스'])
    assert.deepEqual([older.majorRequired, older.majorElective, older.totalCredits], [3, 6, 9])
  }
  const os = record(offering('2026-1', 'NDGE12137'), '2026-1')
  assert.equal(check(2024, [...rows, os]).completedCount, 4)
  assert.deepEqual(rows.map(c => c.detail), ['전선', '전선', '전필'])
})

test('경찰학과·패션디자인학과·유아교육과 등은 학과별로 전필이 바뀌는 학번이 다르다', () => {
  for (const [department, code, term, lastRequired] of [
    ['경찰학과', 'BRIU63363', '2026-2', 2024],
    ['패션디자인학과', 'BWEA16143', '2026-2', 2024],
    ['바이오의약학과', 'BVHB50301', '2025-1', 2024],
    ['메카트로닉스공학과', 'NDGD59589', '2026-1', 2024],
    ['유아교육과', 'BRIW12884', '2026-2', 2025],
  ]) {
    const row = record(offering(term, code), term)
    assert.equal(row.detail, '전선')
    const before = curriculum(department, lastRequired).audit([row])
    const after = curriculum(department, lastRequired + 1).audit([{ ...row, detail: '전필' }])
    assert.deepEqual([before.completedCount, before.majorRequired, before.majorElective], [1, row.credits, 0], department)
    assert.deepEqual([after.completedCount, after.majorRequired, after.majorElective], [0, 0, row.credits], department)
    assert.equal(curriculum('경영학과', lastRequired).audit([row]).completedCount, 0)
  }
})

test('학수번호 우선, 번호 없는 직접 입력, 재수강과 주전공 외 과목을 구분한다', () => {
  const { audit, rule, required } = curriculum('컴퓨터공학과', 2024)
  const row = record(offering('2026-2', 'NDGE12263'), '2026-2')
  const manual = { ...row, subjectCode: undefined, name: ' 컴퓨터 구조 ' }
  assert.equal(audit([manual]).completedCount, 1)
  const ambiguous = [...required, { ...required.find(c => c.id === row.subjectCode), id: 'OTHER' }]
  assert.equal(auditGraduation([manual], rule, ambiguous).completedCount, 0)
  const changed = { ...row, name: '개편 과목명', subjectCode: ' ndge12263 ', grade: 'A+' }
  const retake = audit([changed, { ...row, detail: '전필', term: '2024-2', grade: 'B0' }])
  assert.deepEqual([retake.completedCount, retake.majorRequired, retake.majorElective, retake.totalCredits], [1, 3, 0, 3])
  assert.deepEqual(retake.appliedAsRequired, [changed])
  for (const patch of [{ subjectCode: 'NDDA12263' }, { grade: undefined }, { grade: 'F' },
    { category: 'multiple' }, { category: 'minor' }, { category: 'other' }, { category: 'liberal' }]) {
    const result = audit([{ ...row, ...patch }])
    assert.equal(result.completedCount, 0)
    assert.equal(result.majorRequired, 0)
  }
})

test('모든 학과·학번의 전필과 선택군을 양쪽 이수 구분으로 대조하고 지정 과목과 최저학점을 구분한다', () => {
  for (const { year, department } of graduationRequirementData) {
    const { audit, required, rule } = curriculum(department, year)
    const label = year + ' ' + department
    const rows = required.map(c => ({ category: 'major', name: c.name, subjectCode: c.id, credits: c.credits, grade: 'P' }))
    if (!rows.length) {
      assert.equal(rule.majorRequired, 0, label)
      const result = audit([{ category: 'major', name: '주전공 과목', credits: 3, grade: 'P', detail: '전필' }])
      assert.deepEqual([result.majorRequired, result.majorElective], [0, 3], label)
      continue
    }
    const asElective = audit(rows.map(c => ({ ...c, detail: '전선' })))
    const listed = {'2018 에너지소재학전공':24,'2018 바이오의약학전공':24,'2020 패션디자인전공':14}
    for (const result of [asElective, audit(rows.map(c => ({ ...c, detail: '전필' })))]) {
      assert.equal(result.completedCount, result.majorCount, label)
      assert.equal(result.majorRequired, listed[label] ?? rule.majorRequired, label)
      assert.equal(result.majorRequired + result.majorElective, result.totalCredits, label)
    }
  }
})

const taken = (c, detail = '전선') => ({category:'major', detail, name:c.name, subjectCode:c.id, credits:c.credits, grade:'P'})
test('전필 최저학점과 학과 지정 과목을 별도로 확인하고 초과분을 임의로 전선 처리하지 않는다', () => {
  for (const [department,year,common,minimum,count] of [
    ['에너지소재학전공',2018,12,21,8], ['바이오의약학전공',2018,12,21,8], ['패션디자인전공',2020,2,2,5],
  ]) {
    const {rule,required,audit} = curriculum(department,year)
    const rows = required.map(c => taken(c))
    const justMin = audit(rows.slice(0,year===2018 ? 7 : 1))
    assert.equal(justMin.majorRequired,minimum)
    assert.equal(justMin.split.met,true)
    assert.equal(justMin.split.common,common)
    assert.equal(justMin.primary.checklist.remaining,year===2018 ? 1 : 4)
    assert.equal(justMin.allReady,false)
    const missingCommon = audit(rows.slice(1))
    assert.ok(missingCommon.majorRequired >= minimum)
    assert.equal(missingCommon.split.met,false)
    const all = audit([...rows,{...rows[0],subjectCode:'OTHER',name:'기타 전선',credits:66-common-12}])
    assert.deepEqual([all.majorTotal,all.majorRequired,all.majorElective],[66,common+12,66-common-12])
    assert.equal(all.electiveReview,true)
    assert.equal(all.appliedAsRequired.length,count)
    assert.equal(all.completedCount,count)
    assert.equal(all.primary.checklist.remaining,0)
    assert.equal(all.departmentReview,true)
    assert.equal(all.creditReady,false)
    assert.equal(auditGraduation(rows,rule,required.slice(0,-1)).split,undefined)
    const chat=academicRecords(year+'학번 '+department+' 전필 과목 알려줘').records
    assert.equal(chat[0].courses.length,count)
    assert.match(chat[0].info,new RegExp('최저 '+minimum+'학점'))
    assert.ok(chat[1].url.includes('kku.ac.kr'))
  }
})

test('바이오의약학 18학번 실험 대체는 미이수자에게만 한 번 적용하고 전선·낙제·변경 대상은 구분한다', () => {
  const {audit,required}=curriculum('바이오의약학전공',2018)
  const original=taken(required.find(c=>c.id==='BVHA59522'))
  const capstone=record(offering('2026-2','BVHB57946'),'2026-2')
  const other=record(offering('2024-1','BVHB59760'),'2024-1')
  const accepted={...capstone,detail:'전필'}
  assert.equal(audit([capstone]).completedCount,0)
  assert.match(audit([]).majorCourseNote(capstone),/전필 변경 신청/)
  assert.equal(audit([{...accepted,grade:'F'}]).completedCount,0)
  assert.equal(audit([{...accepted,category:'multiple'}]).completedCount,0)
  const result=audit([accepted,other])
  assert.equal(result.split.accepted.code,'BVHB57946')
  assert.equal(result.completedMajorIds.has('BVHA59522'),true)
  assert.deepEqual([result.split.common,result.majorRequired,result.majorElective],[3,3,3])
  assert.equal(audit([original,accepted]).split.accepted,undefined)
  assert.equal(audit([original,accepted]).majorRequired,3)
  assert.equal(curriculum('바이오의약학전공',2019).audit([accepted]).majorRequired,0)
  const phys=record(offering('2026-1','BVHB52447'),'2026-1')
  assert.equal(audit([phys]).majorRequired,3)
  assert.equal(audit([phys]).completedMajorIds.has('BVHB15928'),false)
})

test('패션디자인 20학번 명칭 변경 전후 과목을 졸업학점에 중복 산입하지 않는다', () => {
  const {audit}=curriculum('패션디자인전공',2020)
  const rows = [['2020-1','BWEA57736'],['2021-1','BWEA56033'],['2026-1','BWEA65450'],
    ['2020-1','BWEA53617'],['2023-1','BWEA63564']].map(([term,code])=>record(offering(term,code),term))
  const all=audit(rows)
  assert.deepEqual([all.completedCount,all.majorRequired,all.majorTotal,all.totalCredits],[2,6,6,6])
  assert.ok(all.completedMajorIds.has('BWEA57736') && all.completedMajorIds.has('BWEA53617'))
  assert.equal(audit([rows[2]]).completedCount,1)
  assert.equal(curriculum('패션디자인학과',2021).audit([rows[2]]).majorRequired,0)
})
