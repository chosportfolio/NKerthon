import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { getGraduationRequirement } from '../src/features/schedule/constants/graduationRequirements.ts'
import { auditGraduation } from '../src/features/schedule/services/graduationAudit.ts'
import { applyHandbookMajors } from '../src/features/schedule/services/handbookMajors.ts'
import { getRequiredMajorCourses } from '../src/features/schedule/services/requiredMajorCourses.ts'
import { creditAnswer } from '../src/features/chat/utils/personalAnswers.ts'

const index = {}
applyHandbookMajors(index, readFileSync('chatbot/kku_data/extra/yoram.jsonl', 'utf8'))
const choice = (department, year = 2026, semester) => ({ department, year, semester })
const course = (category, name, subjectCode, grade = 'P', credits = 3) =>
  ({category, name, subjectCode, grade, credits, detail:'전선', term:'2026-1'})
function audit({department, year}, programs, courses = []) {
  const rule = getGraduationRequirement(department, year)
  const required = getRequiredMajorCourses(index, department, year, rule.majorRequired)
  return auditGraduation(courses, rule, required, null, programs, index)
}

test('영어문화학과의 다전공 의무와 전필 12·전선 28은 2026학번 주전공에만 적용한다', () => {
  const english = choice('영어문화학과')
  const minor = choice('사회복지학과')
  const multiple = choice('경영학과')
  for (const programs of [{}, {minor}, {multiple:choice('산업디자인학과')}]) {
    const result = audit(english, programs)
    assert.equal(result.primary.english.page, 82)
    assert.equal(result.primary.requiredTarget, 12)
    assert.equal(result.primary.electiveTarget, 28)
    assert.equal(result.primary.target, 40)
    assert.equal(result.primary.missingMultiple, true)
    assert.equal(result.additionalReady, false)
    assert.match(result.primary.source.url, /36658/)
  }
  assert.equal(audit(english, {multiple, minor}).primary.missingMultiple, false)
  assert.equal(audit(choice('영어문화학과', 2025), {minor}).primary.target, 66)
  assert.equal(audit(multiple, {minor:english}).primary.missingMultiple, false)
  const answer = creditAnswer('내 졸업요건 알려줘', [], '영어문화학과', '202600001', null, {minor})
  assert.match(answer.answer, /전필 12학점과 전선 28학점/)
  assert.ok(answer.sources.some(source => source.url.includes('36658')))
})

test('미술·체육계열 전입과 보건계열 전출은 선발 시점과 방향에 따라 구분한다', () => {
  const design = choice('산업디자인학과')
  const general = choice('문헌정보학과')
  const sport = choice('스포츠건강학과')
  for (const [primary, other] of [[general,design], [design,sport], [choice('간호학과'),general]]) {
    for (const category of ['multiple','minor']) {
      const result = audit(primary, {[category]:other})
      const item = result.additionalProgress.find(p => p.category === category)
      assert.ok(item.selection.blocked)
      assert.equal(item.target, null)
      assert.equal(result.additionalReady, false)
      assert.equal(result.majorTarget, getGraduationRequirement(primary.department, primary.year).majorTotal)
    }
  }
  assert.equal(audit(design, {multiple:general}).majorTarget, 40)
  assert.equal(audit(choice('패션디자인전공', 2020), {multiple:design}).majorTarget, 40)
  assert.equal(audit(sport, {minor:choice('골프산업학과')}).additionalProgress[1].target, 24)
  assert.equal(audit(general, {multiple:choice('산업디자인학과', 2021)}).majorTarget, 40)
})

test('학기별 전입과 전출 제한이 바뀐 학과만 선발 학기를 요청한다', () => {
  const primary = choice('경영학과')
  const ai = semester => audit(primary, {multiple:choice('AI빅데이터전공', 2026, semester)})
  assert.equal(ai().additionalProgress[0].selection.askSemester, true)
  assert.equal(ai().majorTarget, 66)
  assert.equal(ai(1).additionalProgress[0].target, null)
  assert.equal(ai(2).additionalProgress[0].target, 40)
  assert.equal(ai(2).majorTarget, 40)
  const outbound = semester => audit(choice('국제경영학과'), {multiple:choice('경영학과', 2026, semester)})
  assert.equal(outbound(1).majorTarget, 40)
  assert.equal(outbound(2).majorTarget, 66)
  const medicine = semester => audit(choice('의예과', 2024), {minor:choice('경영학과', 2024, semester)}).additionalProgress[1]
  assert.equal(medicine().selection.askSemester, true)
  assert.equal(medicine(1).selection.blocked, false)
  assert.equal(medicine(2).selection.blocked, true)
  assert.match(medicine(2).selection.message, /2024학년도 2학기/)
  assert.equal(audit(primary, {multiple:choice('컴퓨터공학과')}).additionalProgress[0].selection, null)
})

test('경영학과 다전공의 공통 전필은 재수강 대신 전선 대체 대상으로 분리하고 승인을 추정하지 않는다', () => {
  const primary = choice('경제통상학전공', 2019)
  const rows = [course('major','경영학원론','BRIQ10884'), course('multiple','경영전략','EL01'),
    course('multiple','낙제','EL02','F'), course('multiple','마케팅','BRIR09271')]
  const business = year => audit(primary, {multiple:choice('경영학과',year)}, rows).additionalProgress[0]
  const item = business(2021)
  assert.deepEqual(item.checklist.replacements.map(c=>c.name), ['경영학원론'])
  assert.deepEqual(item.checklist.missing.map(c=>c.name), ['통계학의이해'])
  assert.equal(item.checklist.remaining, 4)
  assert.deepEqual(item.checklist.candidatesForReplacement.map(c=>c.name), ['경영전략'])
  assert.equal(item.checklist.satisfied, false)
  assert.equal(item.credits, 6)
  assert.equal(business(2022).checklist.replacements.length, 0)
  rows.push(course('multiple','경영학원론','BRIR10884'))
  const duplicated = audit(primary, {multiple:choice('경영학과',2021)}, rows)
  assert.equal(duplicated.additionalProgress[0].credits, 6)
  assert.equal(duplicated.additionalProgress[0].checklist.replacements.length, 1)
  assert.match(duplicated.overlaps.get(rows.at(-1)).source.title, /2021학년도 요람 290쪽/)
})

test('이름이 같은 과목은 다른 학수번호로 등록해도 졸업 학점에 중복 반영하지 않는다', () => {
  const primary = choice('컴퓨터공학과')
  const programs = {multiple:choice('경영학과'), minor:choice('경제통상학과')}
  const rows = [course('major','회계 원리','ABC01'),course('multiple','회계원리','BRIR13306'),
    course('minor','회계원리','ABC03'),course('minor','다른 과목','ABC04')]
  const result = audit(primary, programs, rows)
  assert.equal(result.overlaps.size, 2)
  assert.equal(result.totalCredits, 6)
  assert.deepEqual(result.additionalProgress.map(p=>p.credits), [0,3])
  assert.equal(result.additionalProgress[0].checklist.completed.length, 0)
  assert.equal(audit(primary, {}, rows).totalCredits, 12)
  const answer = creditAnswer('졸업까지 몇 학점 남았어?', rows, primary.department, '2026', null, programs)
  assert.match(answer.answer, /졸업 인정 학점은 6학점/)
  assert.match(answer.answer, /126학점 남았어요/)
})

test('졸업작품 경로에는 해당 전공의 이수 과목만 반영하고 부전공에는 별도 시험을 부과하지 않는다', () => {
  const primary = choice('경제통상학과')
  const multiple = choice('컴퓨터공학과')
  const minor = choice('문헌정보학과')
  const rows = [course('multiple','소프트웨어종합설계','NDGE56030'),course('multiple','프로젝트종합설계','NDGE56031','F'),
    course('major','프로젝트종합설계','NDGE56031')]
  const [cs, lis] = audit(primary,{multiple, minor},rows).additionalProgress
  assert.deepEqual(cs.notices[0].routes[0].courses.map(c=>c.completed),[true,false])
  assert.equal(lis.notices[0].confirm,false)
  assert.match(lis.notices[0].description,/제외/)
  const answer = creditAnswer('내 졸업요건 알려줘', rows, primary.department, '2026', null, {multiple,minor})
  assert.match(answer.answer, /부전공생은 응시 대상에서 제외/)
  assert.ok(answer.sources.some(source => source.url === cs.notices[0].url))
  const reversed = audit(primary,{minor:multiple, multiple:minor},rows).additionalProgress
  assert.equal(reversed[0].notices[0].confirm, true)
  assert.equal(reversed[1].notices.length, 0)
})

test('패션디자인 졸업 경로와 바이오의약학과 전선 변경 신청은 실제 이수 내역과 학번을 구분한다', () => {
  const programs = {multiple:choice('경영학과')}
  const fashion = audit(choice('패션디자인학과'),programs,[
    course('major','디자인연구','BWEA16624'),course('liberal','글쓰기 심화','BKSA58152')])
  assert.deepEqual(fashion.primary.notices[0].routes.map(r=>r.courses.map(c=>c.completed)),[[true,false],[false,true]])
  const bio = (year, code) => audit(choice('바이오의약학과',year),programs,[course('major','생리학1',code)]).primary
  assert.match(bio(2024,'BVHB52447').notices[0].description,/생리학1/)
  assert.equal(bio(2025,'BVHB52447').notices.length,0)
  assert.equal(bio(2024,'BVFA52447').notices.length,0)
})
