import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graduationRequirementData as data, handbookSources } from '../src/features/schedule/data/graduationRequirementData.ts'
import { departmentsForYear, getGraduationRequirement as rule, getLiberalCurriculumAreas } from '../src/features/schedule/constants/graduationRequirements.ts'
import { applyHandbookMajors } from '../src/features/schedule/services/handbookMajors.ts'
import { getRequiredMajorCourses } from '../src/features/schedule/services/requiredMajorCourses.ts'
import { auditGraduation, primaryCourseText } from '../src/features/schedule/services/graduationAudit.ts'

const index = {}
applyHandbookMajors(index, readFileSync('chatbot/kku_data/extra/yoram.jsonl', 'utf8'))
const lookup = (department, year) => getRequiredMajorCourses(index, department, year, rule(department, year).majorRequired)
const earned = (course) => ({
  category: 'major', detail: course.choice ? '전선' : '전필', grade: 'P',
  credits: course.credits, name: course.name, subjectCode: course.id,
})

test('2017~2026 학점표 313개 조합에서 전필이 필요한 학과는 모두 해당 연도 요람에 근거한다', () => {
  const rows = data.filter(row => row.year <= 2026)
  assert.equal(rows.length, 313)
  assert.equal(rows.filter(row => !row.majorRequired).length, 40)
  const review = []
  for (const row of rows) {
    const courses = lookup(row.department, row.year)
    assert.equal(Boolean(courses.length), Boolean(row.majorRequired))
    assert.ok(courses.every(c => c.handbookPage && c.credits && /^[A-Z]{4}\d{5}$/.test(c.id)))
    if (courses.some(c => c.reviewNote)) review.push(row.year + row.department)
  }
  assert.deepEqual(review.sort(), ['2018바이오의약학전공', '2018에너지소재학전공', '2020패션디자인전공'])
  assert.equal(rule('간호학과', 2017).majorRequired, 103)
  assert.equal(getLiberalCurriculumAreas(2017, '간호학과')[2].criteria.length, 1)
  assert.ok(lookup('문헌정보학과', 2018).every(c => c.id.startsWith('BRIV')))
  assert.ok(lookup('동화·한국어문화전공', 2019).length)
})

test('선발 연도별 학점표와 학사 안내의 다전공·부전공 기준을 구분하고 미확인 학과는 제외한다', () => {
  assert.deepEqual(Object.values(handbookSources).map(source => source.majorCoursesPage),
    [503, 535, 553, 523, 305, 313, 315, 23, 22, 22])
  const rows = data.filter(row => row.year <= 2026)
  assert.equal(rows.filter(row => row.multiple).length, 281)
  assert.equal(rows.filter(row => row.minor).length, 174)
  assert.equal(rule('식품생명과학전공', 2017).multiple, 40)
  assert.equal(rule('경영학전공', 2020).multiple, 45)
  assert.equal(rule('경영학전공', 2020).minor, null)
  assert.deepEqual(departmentsForYear(2020, 'minor'), [])
  for (const [year, page] of [[2021,307], [2022,315], [2023,317], [2024,25], [2025,24], [2026,24]]) {
    assert.deepEqual(handbookSources[year].primary, {
      credits: 40, educationCredits: 50, multiplePage: page, minorPage: page - 1,
    })
  }
  for (const [year, page] of [[2021,306], [2022,314], [2023,316], [2024,24]]) {
    assert.equal(handbookSources[year].primary.minorPage, page)
    assert.equal(rule('경영학과', year).minor, 24)
    assert.equal(rule('경영학과', year).multiple, 45)
    assert.equal(rule('간호학과', year).minor, null)
  }
  assert.equal(rule('창업경영전공', 2026).multiple, 40)
  assert.equal(rule('스마트푸드테크산업전공', 2026).minor, 24)
  for (const name of ['유아교육과','간호학과','의학과','의예과','국제경영학과','미디어영상학과']) {
    assert.ok(departmentsForYear(2026).includes(name))
    for (const category of ['multiple', 'minor']) {
      assert.equal(rule(name, 2026)[category], null)
      assert.ok(!departmentsForYear(2026, category).includes(name))
    }
  }
})

test('선발 연도와 주전공 입학연도가 다르면 주전공 지정 과목은 입학 당시 과목표로 대조한다', () => {
  const multiple = {year:2026, department:'경영학과'}
  const minor = {year:2025, department:'사회복지학과'}
  const required = lookup('컴퓨터공학과', 2024)
  assert.equal(lookup('컴퓨터공학과', 2026).length, 1)
  const audit = (programs, rows) => auditGraduation(rows, rule('컴퓨터공학과', 2024), required, null, programs, index)
  const rows = [
    {...earned(required[1]), detail:'전선', subjectCode:undefined, name:'자료 구조'},
    {...earned(required[0]), category:'multiple'},
    {...earned(required[2]), category:'minor'},
    {...earned(required[3]), grade:'F'},
    {...earned(required[2]), grade:undefined},
  ]
  for (const [programs, target] of [[{multiple, minor},40], [{multiple},40], [{minor},66], [{},66]]) {
    const {primary, handbookPages} = audit(programs, rows)
    assert.equal(primary.target, target)
    assert.deepEqual(handbookPages, [90])
    assert.equal(primary.checklist.remaining, 3)
    assert.equal(primaryCourseText(primary), '전필 3과목 남음')
    assert.deepEqual(primary.checklist.missing.map(c => c.name), ['컴퓨터구조','데이터베이스','운영체제'])
    assert.deepEqual(primary.checklist.completed.map(c => c.name), ['자료구조'])
  }
  const retake = {...earned(required[0]), grade:'A0', term:'2026-2'}
  assert.equal(audit({multiple}, [...rows, retake]).primary.checklist.remaining, 2)
  assert.equal(primaryCourseText(audit({minor}, required.map(earned)).primary), '전필 이수 완료')
})

test('다전공·부전공을 이수할 때도 주전공 필수 선택군에서 부족한 수만 표시한다', () => {
  const multiple = {year:2026, department:'컴퓨터공학과'}
  const minor = {year:2024, department:'사회복지학과'}
  const required = lookup('경영학과', 2021)
  const audit = (rows, programs) => auditGraduation(rows, rule('경영학과', 2021), required, null, programs, index).primary
  const fixed = required.filter(c => !c.choice).map(earned)
  const candidates = required.filter(c => c.choice).map(earned)
  for (const programs of [{multiple}, {minor}, {multiple, minor}]) {
    const partial = audit([...fixed, ...candidates.slice(0, 3)], programs).checklist
    assert.equal(partial.remaining, 1)
    assert.equal(partial.groups[0].available.length, 4)
    assert.equal(partial.groups[0].remaining, 1)
    const done = audit([...fixed, ...candidates.slice(0, 4)], programs).checklist
    assert.equal(done.remaining, 0)
    assert.equal(done.groups[0].remaining, 0)
    assert.equal(done.completed.length, 6)
  }
})

test('주전공 전필 없음, 불완전한 표, 전출 제한과 추가 확인이 필요한 기준을 구분한다', () => {
  const programs = {multiple: {year:2026, department:'경영학과'}}
  const inspect = (department, year, required = lookup(department, year), transfer = null) =>
    auditGraduation([], rule(department, year), required, transfer, programs, index).primary
  assert.equal(primaryCourseText(inspect('경찰학과', 2026)), '지정 전필 없음')
  assert.equal(primaryCourseText(inspect('컴퓨터공학과', 2024, [])), '전필 확인 필요')
  assert.equal(inspect('패션디자인전공', 2020).checklist.verified, true)
  assert.equal(inspect('패션디자인전공', 2020).checklist.remaining, 5)
  assert.equal(inspect('간호학과', 2026).checklist.needsReview, true)
  assert.equal(inspect('생명공학전공', 2017).checklist.exceedsTarget, true)
  const transfer = inspect('컴퓨터공학과', 2024, undefined, {total:60, required:12, elective:0})
  assert.equal(transfer.checklist.needsReview, true)
  assert.equal(transfer.checklist.remaining, 4)
})

test('전필이 없는 주전공에서도 다전공과 부전공의 선발 연도별 미이수 과목을 따로 대조한다', () => {
  const primary = rule('경찰학과', 2026)
  assert.equal(primary.majorRequired, 0)
  const programs = {
    multiple: { year: 2021, department: '경영학과' },
    minor: { year: 2024, department: '컴퓨터공학과' },
  }
  const audit = rows => auditGraduation(rows, primary, [], null, programs, index)
  const course = (category, name, subjectCode, grade = 'P') =>
    ({ category, name, subjectCode, grade, term: '2025-1', detail: '전선', credits: 3 })
  const rows = [
    course('major', '경영학원론', 'BRIR10884'),
    course('multiple', '통계학의 이해', ' brir11348 '),
    course('multiple', '마케팅', 'BRIR09271'),
    course('multiple', '경영학원론', 'OTHER'),
    course('minor', '자료 구조'),
    course('minor', '컴퓨터구조', 'NDGE12263', 'F'),
    course('minor', '데이터베이스', 'NDGE11863', ''),
  ]
  const [business, computer] = audit(rows).additionalProgress.map(item => item.checklist)
  assert.deepEqual(business.pages, [343, 344])
  assert.ok(business.departmentNotice)
  assert.deepEqual(business.missing.map(c => c.name), ['경영학원론'])
  assert.equal(business.groups[0].remaining, 3)
  assert.equal(business.groups[0].available.length, 6)
  assert.equal(business.remaining, 4)
  assert.equal(business.satisfied, false)
  assert.equal(computer.required, false)
  assert.equal(computer.satisfied, true)
  assert.deepEqual(computer.pages, [90])
  assert.deepEqual(computer.completed.map(c => c.name), ['자료구조'])
  assert.equal(computer.remaining, 3)
  assert.ok(computer.missing.some(c => c.name === '컴퓨터구조'))
  assert.ok(computer.missing.some(c => c.name === '데이터베이스'))

  const retake = {...rows[1], category:'major', term:'2026-1', grade:'A+'}
  assert.equal(audit([...rows, retake]).additionalProgress[0].checklist.remaining, 5)
  const changed = auditGraduation(rows, primary, [], null, {
    multiple: { year: 2025, department: '경영학과' },
  }, index).additionalProgress
  assert.equal(changed[0].checklist.required, false)
  assert.equal(changed[0].checklist.groups.length, 0)
  assert.deepEqual(changed[0].checklist.pages, [63, 64])
  assert.equal(changed[1].checklist, null)
})

test('필수 선택군을 채운 뒤에는 여분의 후보 과목을 미이수 전필로 세지 않는다', () => {
  const programs = { multiple: { year: 2019, department: '소프트웨어전공' } }
  const audit = rows => auditGraduation(rows, rule('경찰학과', 2018), [], null, programs, index)
  const check = audit([]).additionalProgress[0].checklist
  assert.equal(check.required, true)
  assert.equal(check.groups[0].remaining, 2)
  const rows = [...check.missing, ...check.groups[0].available.slice(0, 2)]
    .map(c => ({...earned(c), category: 'multiple'}))
  const filled = audit(rows).additionalProgress[0].checklist
  assert.equal(filled.groups[0].available.length, 1)
  assert.equal(filled.remaining, 0)
  assert.equal(filled.satisfied, true)
  const creditsOnly = audit([{...rows[0], name:'기타 과목', subjectCode:'EL01', credits:40}])
  assert.equal(creditsOnly.additionalReady, true)
  assert.equal(creditsOnly.additionalCoursesReady, false)
  assert.equal(creditsOnly.allReady, false)
})

test('추가 전공의 전필 0학점, 요람 표 불일치, 개설자료만 있는 경우를 구분한다', () => {
  const lookup = (department, year, source = index) => auditGraduation([], rule('컴퓨터공학과', 2021), [], null,
    {multiple: {department, year}}, source).additionalProgress[0].checklist
  assert.equal(lookup('식품학과', 2021).hasRequirements, false)
  const review = lookup('패션디자인전공', 2020)
  assert.ok(review.reviewNote)
  assert.equal(review.verified, true)
  assert.equal(review.remaining, 5)
  assert.equal(review.satisfied, false)
  const unavailable = lookup('경영학과', 2021, {경영: {2021: [{id:'UNKNOWN', name:'개설자료'}]}})
  assert.equal(unavailable.verified, false)
  assert.equal(unavailable.satisfied, false)
  assert.deepEqual(unavailable.missing, [])
})

test('경영학과 7개 중 4과목을 전필로 인정하고 초과 이수분과 낙제 과목을 구분한다', () => {
  const dept = rule('경영학과', 2022)
  const courses = lookup(dept.department, dept.year)
  const fixed = courses.filter(c => !c.choice).map(earned)
  const options = courses.filter(c => c.choice).map(earned)
  assert.equal(options.length, 7)
  const check = (...extra) => auditGraduation([...fixed, ...extra], dept, courses)
  const partial = check(...options.slice(0, 3), { ...options[3], grade: 'F' })
  assert.equal(partial.choices[0].completed, 3)
  assert.equal(partial.majorRequired, dept.majorRequired - 3)
  const full = check(...options.map(c => ({ ...c, detail: '전필' })))
  assert.equal(full.majorRequired, dept.majorRequired)
  assert.equal(full.majorElective, 9)
  assert.equal(full.completedCount, fixed.length + 4)
  assert.equal(full.majorTotal, full.totalCredits)
})

test('ICT 학부 공통, 생명공학과 실험 선택군, 간호학과 필수 전선은 서로 다른 기준을 적용한다', () => {
  for (const [department, year, counts] of [
    ['소프트웨어전공', 2020, [2]], ['생명공학과', 2021, [1, 2]], ['간호학과', 2018, [1, 1, 1, 1]],
  ]) {
    const courses = lookup(department, year)
    const result = auditGraduation(courses.map(earned), rule(department, year), courses)
    assert.deepEqual(result.choices.map(g => g.count).sort(), counts)
    assert.equal(result.majorRequired, rule(department, year).majorRequired)
    if (department === '간호학과') assert.ok(result.choices.every(g => g.elective))
  }
})

test('의예과와 의학과의 통합 학점 및 12학점 실습을 검증한다', () => {
  for (const [year, total] of [[2022,244], [2023,244], [2024,243], [2025,237], [2026,232]]) {
    const courses = lookup('의학과', year)
    assert.equal(rule('의예과', year).graduation, total)
    assert.equal(rule('의학과', year).graduation, total)
    if (year === 2026) assert.equal(courses.find(c => c.id === 'BUCA15368').credits, 12)
    assert.equal(courses.filter(c => !c.id.startsWith('BUCA')).reduce((s, c) => s + c.credits, 0), year === 2026 ? 47 : 48)
    assert.equal(courses.reduce((s, c) => s + c.credits, 0) + rule('의학과', year).liberal, total)
  }
})
