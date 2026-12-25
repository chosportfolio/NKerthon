import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collectPrograms } from '../scripts/sync-programs.mjs'
import { articles, parseNotices, parseSelection } from '../scripts/program-notices.mjs'
import { boards } from '../scripts/program-boards.mjs'
import { buildBook } from '../scripts/program-handbooks.mjs'
import { createProgramUpdates, readProgramFeed } from '../server/program-updates.mjs'
import { applyProgramFeed, validProgramFeed, noticesFor, subscribePrograms } from '../src/features/schedule/data/programUpdates.ts'
import { getGraduationRequirement, admissionYears } from '../src/features/schedule/constants/graduationRequirements.ts'
import { auditGraduation } from '../src/features/schedule/services/graduationAudit.ts'
import { getRequiredMajorCourses } from '../src/features/schedule/services/requiredMajorCourses.ts'
import { creditAnswer } from '../src/features/chat/utils/personalAnswers.ts'
import { academicRecords } from '../server/academic-records.mjs'

const department = '컴퓨터공학과'
const cs = boards.find(b=>b.department === department)
const url = 'https://cs.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=140&SITE_NO=23&BOARD_SEQ=3&BBS_SEQ=99999'
const post = (body, title = '2026학년도 다전공 이수기준') => ({title, url, date:'2026-12-25',department,body})
const stamp = Date.now()-999999
const feed = (index, notices = []) => ({version:1,checkedAt:stamp+index,notices,selections:[],books:[],problems:[]})
const raw = readFileSync('chatbot/kku_data/extra/yoram.jsonl','utf8').trim().split('\n').map(JSON.parse)
const sample = () => raw.filter(d=>d.metadata.year===2026).map(d=>({
  ...d, id:d.id.replace('2026','2027'), metadata:{...d.metadata,year:2027},
}))

test('학교 공개 게시물에서만 요건을 추출하고 작성자 정보와 외부 URL은 배포하지 않는다', () => {
  const row = {SUBJECT:'다전공 안내', SITE_NO:23, BOARD_SEQ:3, BBS_SEQ:99999, OPEN_YN:'Y', SECRET_YN:'N',
    WRITE_DATE:'2026.12.25',CONTENTS:'<script>다전공 90학점</script>다전공 42학점', WRITER_NM:'개인정보'}
  const list = articles(cs,[row, {...row,OPEN_YN:'N'}, {...row,SECRET_YN:'Y'}, {...row,SITE_NO:62},{...row,BBS_SEQ:'abc'}])
  assert.equal(list.length,1)
  assert.equal(list[0].url,url)
  assert.equal(list[0].body,'다전공 42학점')
  assert.ok(!JSON.stringify(list[0]).includes('개인정보'))
  const data = feed(1,parseNotices(post('다전공 이수학점 45학점')))
  assert.equal(validProgramFeed(data),true)
  data.notices[0].url = 'https://evil.example/?x=kku.ac.kr'
  assert.equal(validProgramFeed(data),false)
})

test('선발 연도·전공 구분·학점이 불분명한 공지로 학점 목표를 변경하지 않는다', () => {
  for (const item of [post('다전공 45학점. 다전공 48학점.'),post('다전공 42학점','다전공 공지'),
    post('2025학년도 선발자 다전공 45학점'), post('다전공 45학점','2026학년도 다전공 이수기준 개정안'),
    post('다전공 45학점 미만'),post('다전공 전필 포함하지 않음'),post('다전공 45학점','2026학년도 1학기 다전공 이수기준')]) {
    const parsed = parseNotices(item)
    assert.ok(!parsed.some(n=>n.credits || n.mandatory),item.title)
  }
  const exam = parseNotices(post('주전공, 다전공, 부전공 제외. 졸업시험에서 75점 이상','졸업시험 안내'))
  assert.equal(exam.find(n=>n.role==='minor').exempt,true)
  assert.match(exam.find(n=>n.role==='multiple').summary,/75점/)
  const both = parseNotices(post('다전공 42학점. 부전공 24학점.', '2026학년도 다·부전공 이수 기준'))
  assert.deepEqual(both.map(n=>n.credits),[42,24])
  assert.equal(validProgramFeed(feed(2,parseNotices(post('다전공 99학점')))),false)
})

test('첨부와 같은 번호의 수정 공지를 다시 읽고 수집 장애 시 이전 값을 보존한다', async () => {
  const collect = (prev,article,attachments) => collectPrograms(prev,{now:stamp+2,targets:[cs],read:async()=>[article],attachments})
  const v1 = await collect(null,{...post('첨부 참고'),files:1},async()=> '다전공 42학점.')
  assert.equal(v1.notices[0].credits,42)
  const v2 = await collect(v1,post('다전공 45학점.'))
  assert.deepEqual(v2.notices.map(n=>n.credits),[45])
  const pending = await collect(v2,post('다전공 이수조건은 학과 내규를 확인하세요.'))
  assert.equal(pending.notices.find(n=>n.topic==='credits').credits,45)
  assert.ok(pending.problems.includes(department))
  await assert.rejects(collectPrograms(v2,{targets:[cs],read:async()=>{throw Error('응답 없음')}}),/기존 자료/)
})

test('선발 공지의 교내 전입·전출을 구별하고 학기별로 계산을 바꾼다', () => {
  const selection = s => parseSelection({
    title:'2026학년도 '+s+'학기 다(부)전공 신청 안내',
    url:'https://www.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=1740&SITE_NO=2&BOARD_SEQ=18&BBS_SEQ=998'+s,
    body:'예체능계열로의 다·부전공 신청은 동일계열 내에서만 가능',
    html:'<table><tr><td>구분</td><td>디자인대학 전체</td><td>간호학과</td><td>컴퓨터공학과</td></tr>'+
      '<tr><td>전입</td><td>불가능</td><td>불가능</td><td>'+(s===1?'불가능':'가능')+'</td></tr>'+
      '<tr><td>전출</td><td>가능</td><td>불가능</td><td>가능</td></tr></table>',
  })
  const data = {...feed(3),selections:[selection(1),selection(2)]}
  assert.equal(applyProgramFeed(data),true)
  const result = semester=>auditGraduation([],getGraduationRequirement('경영학과',2026),[],null,{multiple:{department,year:2026,semester}})
  assert.ok(result().additionalProgress[0].selection.askSemester)
  assert.equal(result(1).majorTarget,66)
  assert.equal(result(2).majorTarget,40)
})

test('다음 학년도 요람에서 과목·학점·출처를 함께 갱신하고 불완전한 자료로 덮어쓰지 않는다',()=>{
  const docs = sample()
  const table = docs.find(d=>d.id.endsWith('-credits'))
  table.text = table.text.replace(/(컴퓨터공학과\s+31\s+\d+\s+\d+\s+\d+\s+)40\s+24/,(_,prefix)=>prefix+'42 27')
  const book = buildBook(docs,2027)
  const data = {...feed(4),books:[book]}
  assert.equal(applyProgramFeed(data),true)
  assert.ok(admissionYears.includes(2027))
  const rule = getGraduationRequirement(department,2027)
  assert.equal(rule.multiple,42)
  assert.equal(rule.minor,27)
  const required = getRequiredMajorCourses({},department,2027,rule.majorRequired)
  assert.ok(required.some(item=>item.id==='NDGE15060' && item.handbookPage))
  assert.match(academicRecords('2027학년도 컴퓨터공학과 부전공 몇 학점').records[0].info,/27학점/)
  const broken = structuredClone({...data,checkedAt:stamp+5})
  broken.books[0].courses[department].pop()
  assert.equal(applyProgramFeed(broken),false)
  assert.equal(getGraduationRequirement(department,2027).minor,27)
})

test('새 공지를 적용한 즉시 주전공과 추가 전공의 학점·전필, 챗봇의 안내를 같은 기준으로 계산한다',()=>{
  const notes = parseNotices(post('다전공 48학점. 다전공 전필 포함. 부전공 27학점. 부전공 필수과목: NDGE15060.'))
  const primary = parseNotices(post('다전공 이수가 필수. 전필 12학점, 전선 30학점 / 전공 42학점','2026학번부터 졸업 이수 안내'))
  let count = 0
  const unsubscribe = subscribePrograms(()=>count++)
  assert.ok(applyProgramFeed({...feed(6,[...notes,...primary]),books:[buildBook(raw,2026)]}))
  assert.equal(applyProgramFeed(feed(5)),false)
  unsubscribe()
  assert.equal(count,1)
  const main = getGraduationRequirement('경영학과',2026)
  const other = {year:2026,department}
  const results = category=>auditGraduation([],main,[],null,{[category]:other},{}).additionalProgress
  assert.equal(results('multiple')[0].target,48)
  assert.match(academicRecords('2026학년도 컴퓨터공학과 다전공 몇 학점').records[0].info,/48학점/)
  assert.equal(results('multiple')[0].checklist.required,true)
  assert.equal(results('minor')[1].target,27)
  assert.deepEqual(results('minor')[1].checklist.missing.map(c=>c.id),['NDGE15060'])
  assert.equal(noticesFor(department,2025,'minor').length,0)
  const primaryResult = auditGraduation([],getGraduationRequirement(department,2026),[],null,{minor:{year:2026,department:'경영학과'}})
  assert.equal(primaryResult.majorTarget,42)
  assert.ok(primaryResult.primary.missingMultiple)
  const reply = creditAnswer('내 졸업요건 알려줘',[],department,'2026',null)
  assert.match(reply.answer,/전선 30학점/)
  assert.ok(reply.sources.some(s=>s.url===url))
})

test('서버는 하나의 공개 요청만 수행하고 이전 판본·변조 응답·장애·재시작에도 정상 자료를 보존한다',async t=>{
  const db = new DatabaseSync(':memory:')
  t.after(()=>db.close())
  let now=stamp, requests=0, next=feed(10)
  const load=()=>readProgramFeed(async (input,opts)=>{
    requests++
    assert.match(input,/^https:\/\/raw\.githubusercontent\.com\/chosportfolio\/NKerthon\/program-updates\//)
    assert.equal(opts.headers,undefined)
    return Response.json(next)
  })
  const service = createProgramUpdates(db,load,()=>now,null)
  await Promise.all([service.refresh(),service.refresh()])
  assert.equal(requests,1)
  for(const invalid of [feed(8),{...feed(11),version:3},{...feed(12),notices:[{}]}]) {
    next=invalid
    now+=3600001
    assert.equal((await service.refresh()).checkedAt,stamp+10)
  }
  const restored=createProgramUpdates(db,async()=>{throw Error('수집 실패')},()=>now,null)
  assert.equal((await restored.refresh()).checkedAt,stamp+10)
})
