import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyText, parseAppendix } from '../scripts/program-cohort-rules.mjs'
import { collectCohorts } from '../scripts/program-cohorts.mjs'
import { initialRevisions, nursingPage, validCohortWatch, watchTargets } from '../src/features/schedule/data/cohortUpdates.ts'
import { validProgramFeed } from '../src/features/schedule/data/programUpdates.ts'

const [,ai,food,counsel,nurse] = watchTargets
const now = Date.parse('2027-03-03T12:00:00+09:00')
const nurseText='2017학년도 입학생의 졸업 최저 이수학점은 교양 26학점, 전공필수 103학점, 전선 6학점, 총 135학점'
const entry=(watch,t)=>watch.entries.find(v=>v.department===t.department)
const url='https://kle.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=310&SITE_NO=54&BOARD_SEQ=1&BBS_SEQ=99999'
const post={date:'2027-03-02',title:'AI빅데이터전공 26학번 졸업요건',body:'졸업시험 또는 공인어학성적 TOEIC 700점 이상',url}
const fakeLaw='건국대학교학칙 졸업논문(시험) 관련 시행요강 제3조(졸업요건) 졸업요건 중 1가지를 충족. 부칙 2027년 1월 1일부터 시행'
const header=['졸업논문','졸업시험','졸업작품','실습실기','TOEIC','TOEFL(iBT)','IELTS','TEPS','JPT','HSK','기타','기타']
function appendix(major='빅데이터전공',note='') {
  return {body:'(별표2) GLOCAL(글로컬)캠퍼스 대학별 졸업요건',cells:[
    ...header.map((s,i)=>[4+i,i>=4 && i<=10 ? 1 : 0,1,1,s]),
    [1,10,2,3,'첨단산업융합학과'],[3,11,1,1,major],
    ...['X','O','X','X','700','80','5','265','600','5급','',note].map((s,i)=>[i+4,11,1,1,s]),
  ]}
}

function run({posts=[],prior,table=appendix(),fail='',page='',law=fakeLaw,access=true}={}) {
  const request=async (target,opts)=>{
    assert.equal(opts.redirect,'error')
    if (fail && target.includes(fail)) throw Error('일시 장애')
    const u=new URL(target)
    if (target===nursingPage) return new Response('<h3>간호학과 졸업이수학점</h3><p>'+page+'</p>')
    if (target===post.url) return new Response(access ? 'BBS_SEQ=99999' : '읽기 권한이 없습니다')
    if (u.pathname.endsWith('FullView.do')) {
      return new Response('<option selected value="'+initialRevisions[u.searchParams.get('SEQ')]+'"><script>showDate(\'20270101\', 1)</script>')
    }
    if (u.pathname.endsWith('FullContent.do')) return new Response(law)
    if (u.pathname.endsWith('RevisionInfo.do')) return new Response('<a href="javascript:fileDown(\'999\', \'attach\');"> (별표2) GLOCAL 졸업요건.hwp</a>')
    assert.equal(opts.body.get('FILE_SEQ'),'999')
    return new Response('school')
  }
  return collectCohorts(prior,new Map([['kle',posts],['nursing',[]]]),{request,now,decode:()=>table,
    warn:(_,e)=>{if (!fail) throw e}})
}

test('정확한 입학연도와 현재 전공만 허용하고 예고·복수 조건·미완성 표는 보류한다',()=>{
  for (const bad of ['25학번','2026년 졸업예정자','2026학년도 2학기','26~27학번','26학번 변경 전',
    '26학번 면제','26학번 개정(안)','26학번 다전공','26학번 상담심리전공','26학번 25학번']) {
    assert.notEqual(classifyText(ai,'AI빅데이터전공 '+bad+' 졸업시험 필수')?.kind,'assessment')
  }
  assert.equal(classifyText(counsel,'사회복지상담심리전공 26학번 졸업시험 필수'),undefined)
  assert.equal(classifyText(food,'이차전지전공 26학번 졸업시험 필수'),undefined)
  assert.equal(classifyText(ai,'26학번 AI빅데이터전공 졸업시험 안내'),'review')
  assert.equal(classifyText(ai,post.title+' TOEIC 700점 및 HSK 5급'),'review')
  assert.equal(classifyText(ai,post.title+' 졸업시험 및 TOEIC 700점'),'review')
  assert.equal(classifyText(ai,post.title+' 졸업시험 또는 TOEIC 1000점'),'review')
  assert.equal(classifyText(ai,post.title+' 졸업시험 또는 공인어학성적'),'review')
  assert.equal(classifyText(nurse,'간호학과 '+nurseText.replace('6학점, 총','10학점, 총')),'review')
  assert.equal(classifyText(nurse,'간호학과 '+nurseText.replace('총 135학점','')),'review')
  assert.equal(classifyText(nurse,'간호학과 '+nurseText.replace('전공필수 103','전공기초 19학점 전공필수 84')).required,103)
  const combined='간호학과 2017~2019학년도 입학생은 졸업에 필요한 최저 이수 학점이 교양 30학점, 전공기초 19학점, 전공필수 80학점, 전공선택 6학점으로 총 135학점임.'
  assert.equal(classifyText(nurse,combined).required,99)
  assert.equal(classifyText(nurse,combined.replace('2017~','2018~')),undefined)
  assert.equal(classifyText(nurse,combined.replace('~2019학년도','학년도 이후')).elective,6)
})

test('별표 2는 상위 학과와 전공, 각 열을 검증하며 조건부 각주나 시행 전 판본은 자동 승인하지 않는다',async()=>{
  assert.equal(parseAppendix(appendix()).size,0)
  assert.equal(parseAppendix(appendix(counsel.department)).get(counsel.department),'review')
  assert.equal(parseAppendix(appendix(ai.department,'주1)')).get(ai.department),'review')
  const damaged=appendix(ai.department)
  damaged.cells[2][4]='기타'
  assert.throws(()=>parseAppendix(damaged),/열 구성/)
  const valid=await run({table:appendix(ai.department)})
  assert.deepEqual(entry(valid,ai).result,{kind:'assessment',options:['졸업시험'],scores:{TOEIC:700,iBT:80,IELTS:5,TEPS:265,JPT:600,HSK:5}})
  assert.equal(entry(await run({table:appendix(ai.department),law:fakeLaw+'하되, 별표2는 2028년 2월 졸업부터 적용한다.'}),ai).status,'review')
})

test('공개 자료만 반영하고, 동일 글 정정과 출처 간 충돌, 접근 제한과 조회 장애를 구분한다',async()=>{
  const empty=await run()
  assert.equal(empty.entries.filter(v=>v.status==='pending').length,5)
  const valid=await run({posts:[post],page:nurseText})
  assert.equal(entry(valid,ai).result.scores.TOEIC,700)
  assert.equal(entry(valid,nurse).result.elective,6)
  assert.equal(entry(valid,food).status,'pending')
  assert.equal(entry(await run({prior:valid,posts:[{...post,body:'졸업시험 필수'}]}),ai).result.scores.TOEIC,undefined)
  assert.equal(entry(await run({prior:valid,posts:[{...post,body:'변경 전 자료'}]}),ai).status,'review')
  assert.equal(entry(await run({posts:[post],table:appendix(ai.department)}),ai).status,'review')
  assert.equal(entry(await run({posts:[post],access:false}),ai).status,'review')
  assert.deepEqual(entry(await run({prior:valid,fail:'MENU_ID=110'}),nurse),entry(valid,nurse))
  assert.deepEqual(entry(await run({prior:valid,fail:'fileDown'}),ai),entry(valid,ai))
  assert.equal(entry(await run({posts:[post],fail:'fileDown'}),ai).status,'pending')
  assert.equal(entry(await run({prior:valid}),ai).status,'applied')
  const rule='건국대학교학칙 졸업논문(시험) 관련 시행요강<p>간호학과 '+nurseText+'<p>부칙 2027년 1월 1일부터 시행한다.</p>'
  assert.equal(entry(await run({law:rule}),nurse).status,'applied')
  assert.equal(entry(await run({law:rule.replace('2027년','2028년')}),nurse).status,'review')
})

test('변조된 URL, 대상 학번, 학점, 중복 행은 수집·서버·브라우저 경계에서 거부한다',async()=>{
  const watch=await run({posts:[post],page:nurseText})
  const feed=cohorts=>({version:1,checkedAt:Date.now(),books:[],selections:[],notices:[],problems:[],cohorts})
  assert.ok(validProgramFeed(feed(watch)))
  for (const edit of [c=>entry(c,ai).url='https://example.org/', c=>entry(c,ai).url=nursingPage,
    c=>entry(c,nurse).year=2018,c=>entry(c,nurse).result.required=90,c=>entry(c,ai).result.scores.TOEIC=1000,
    c=>c.entries[3]=c.entries[2],c=>entry(c,ai).result.raw='PII']) {
    const copy=structuredClone(watch)
    edit(copy)
    assert.equal(validCohortWatch(copy),false)
    assert.equal(validProgramFeed(feed(copy)),false)
  }
})
