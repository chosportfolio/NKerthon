import assert from 'node:assert/strict'
import test from 'node:test'
import { academicFor, validAcademicData } from '../src/features/schedule/data/academicUpdates.ts'
import { graduationRequirementData as rows } from '../src/features/schedule/data/graduationRequirementData.ts'
import { allProgramRows, validProgramFeed } from '../src/features/schedule/data/programUpdates.ts'
import { parsePolicy, parseAnnouncement } from '../scripts/program-academic-rules.mjs'
import { workbookRows } from '../scripts/program-workbook.mjs'

const department='컴퓨터공학과'
const url='https://cs.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=140&SITE_NO=23&BOARD_SEQ=3&BBS_SEQ=901'
const coverage={}
for(const r of rows) coverage[r.year]=(coverage[r.year]??0)+1
const parse=(title,body)=>parsePolicy({title,body,rows,department})
const credits='전필 12학점, 전선 56학점, 교양 31학점, 총 124학점'
const pair='컴퓨터구조(NDGE12263) → 컴퓨터설계(NDGE99999)'
const source=(rules,link=url)=>({rules,url:link,date:'2027-03-02',digest:'b'.repeat(64),review:false})
const snapshot=(...sources)=>({coverage,medicine:3729,sources})
const feed=academic=>({version:1,checkedAt:Date.now(),books:[],problems:[],notices:[],selections:[],academic})

test('모든 지원 입학연도와 학과 조합의 단일전공 명시 기준을 정확한 학번에서만 판독한다',()=>{
  assert.deepEqual(allProgramRows([]),rows)
  for (const {year,department} of rows) {
    const scope={rows,department:'',title:year+'학번 '+department+' 졸업요건'}
    const rules=parsePolicy({...scope,body:credits})
    if(year===2017 && department==='간호학과') assert.deepEqual(rules,[])
    else assert.deepEqual(rules,[{year,department,value:{kind:'credits',required:12,elective:56,liberal:31,total:124}}],year+department)
  }
  assert.deepEqual(parse('2023~2025학번 졸업요건',credits).map(r=>r.year).sort(),[2023,2024,2025])
  assert.deepEqual(parse('25학번 이후 졸업요건',credits).map(r=>r.year).sort(),[2025,2026])
  assert.equal(parse('2024학년도 입학생 졸업요건','졸업시험 또는 TOEIC 750점 이상')[0].value.scores.TOEIC,750)
  for (const title of ['2026학년도 1학기 졸업요건','24학번 졸업요건 개정(안)','24학번 다전공 졸업요건',
    '24학번 간호학과 졸업요건','23학번 및 24학번 졸업요건','2024년 졸업예정자 졸업요건']) assert.deepEqual(parse(title,credits),[])
  for (const text of [credits.replace('124','90'),credits.replace('전필','전공'),credits+' 단, 편입생 제외',credits+' 2029년 2월부터 시행'])
    assert.deepEqual(parse('24학번 졸업요건',text),[])
})

test('명칭변경과 대체의 방향·기간·충돌을 구별하고 이수구분을 추정하지 않는다',()=>{
  const table={title:'2024학번 컴퓨터공학과 전필 대체과목',rows,department,
    body:'원과목 학수번호 교과목명 대체과목 학수번호 교과목명\nNDGE12263 컴퓨터구조 NDGE99999 컴퓨터설계\nNDGE11863 데이터베이스 NDGE99998 DB설계'}
  assert.deepEqual(parseAnnouncement(table).map(r=>r.value.next),['NDGE99999','NDGE99998'])
  assert.deepEqual(parseAnnouncement({...table,body:table.body+'\n단, 휴학생 제외'}),[])
  const rename=parse('24학번 과목명 변경',pair)
  const substitute=parse('24학번 전필 대체과목',pair)
  assert.equal(rename[0].value.kind,'rename')
  assert.equal(substitute[0].value.kind,'substitute')
  assert.equal(substitute[0].value.previous,'NDGE12263')
  for(const body of [pair.replace('→','←'),pair.replace('NDGE12263',''),pair+' 또는 통신(BVAB12345)',pair+' 불가'])
    assert.deepEqual(parse('24학번 전필 대체과목',body),[])
  const a=snapshot(source(rename),source(substitute,url+'2'))
  assert.equal(academicFor(a,department,2024).pairs.length,0)
  assert.equal(academicFor(a,department,2024).review.length,2)
  assert.equal(academicFor(a,department,2025).review.length,0)
  const b=snapshot(source(parse('24학번 졸업요건',credits)),source(parse('24학번 졸업요건',credits.replace('56','55')),url+'2'))
  assert.equal(academicFor(b,department,2024).credits,undefined)
  assert.ok(validProgramFeed(feed(b)))
})

test('원문 도메인과 게시판, 학과·학번, 검증된 구조 외 필드를 검사한다',()=>{
  const data=snapshot(source(parse('24학번 과목명 변경',pair)))
  assert.ok(validAcademicData(data,rows))
  for (const edit of [
    s=>s.url=s.url.replace('cs.kku','evil.kku'),s=>s.url=s.url.replace('140','145'),
    s=>s.rules[0].year=2015,s=>s.rules[0].value.next='code',s=>s.rules[0].value.raw='본문',
    s=>s.rules[0].department='존재하지않는전공',s=>s.rules[0].value.oldName='https://example.org',
  ]) {
    const copy=structuredClone(data)
    edit(copy.sources[0])
    assert.equal(validProgramFeed(feed(copy)),false)
  }
  assert.equal(validProgramFeed(feed({...data,coverage:{2024:1}})),false)
})

test('엑셀은 학수번호·명칭 열을 찾아 방향을 검증하고 열 이동과 빈 번호를 구별한다',()=>{
  const grid=[['학과명','변경 전(2026)','','','변경 후(2027)','',''],['','학수번호','교과목명','','','학수번호','과목명'],
    [department,'NDGE12263','컴퓨터구조','','','NDGE99999','컴퓨터설계']]
  const read=rows=>workbookRows([{name:'2027',rows}])
  assert.deepEqual(read(grid),[[department,2027,'NDGE12263','컴퓨터구조','NDGE99999','컴퓨터설계']])
  for (const edit of [r=>r[0].reverse(),r=>r[1][2]='비고',r=>r[2][5]='']) {
    const copy=structuredClone(grid)
    edit(copy)
    assert.throws(()=>read(copy))
  }
})

test('최신 별표에서 다른 학과가 바뀐 경우와 해당 학과가 변경된 경우 및 시행 전을 구분한다',async()=>{
  const {parseLaw}=await import('../scripts/program-academic.mjs')
  const check=(method,from='20270101')=>{
    const lines=['졸업논문(시험) 관련 시행요강 제3조(졸업요건) 졸업요건 중 1가지를 충족. 부칙 2027년 1월 1일부터 시행']
    const values=['X',method==='시험'?'O':'X',method==='작품'?'O':'X','X','-','-','-','-','-','-','-','']
    const appendix={cells:[[2,10,2,1,'경찰학'],...values.map((v,i)=>[i+4,10,1,1,v])]}
    return parseLaw({seq:193,id:4001,date:from.replace(/(....)(..)(..)/,'$1-$2-$3'),lines,appendix},rows,'2027-03-02')
  }
  assert.deepEqual(check('시험'),[])
  assert.deepEqual(check('작품','20280201'),[])
  const modified=check('작품')
  assert.ok(modified.length>1)
  assert.ok(modified.every(r=>r.department==='경찰학과' && r.value.options.join()==='졸업작품'))
})
