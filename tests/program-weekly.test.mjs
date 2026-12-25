import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { archiveBoards, departmentPages } from '../src/features/schedule/data/schoolSources.ts'
import { graduationRequirementData as rows } from '../src/features/schedule/data/graduationRequirementData.ts'
import { validProgramFeed } from '../src/features/schedule/data/programUpdates.ts'
import { academicFor, medicalList, csPage } from '../src/features/schedule/data/academicUpdates.ts'
import { collectAcademic, publicReader } from '../scripts/program-academic.mjs'
import { weeklyPass, weeklySources, imageRefs, readScan } from '../scripts/program-weekly.mjs'
import { boards, extraBoards } from '../scripts/program-boards.mjs'

const now=Date.parse('2026-12-26T00:00:00+09:00')
const dept='컴퓨터공학과'
const url='https://cs.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=140&SITE_NO=23&BOARD_SEQ=3&BBS_SEQ=77777'
const path='/directFile/attach/smartEditor/202612/sketch.png'
const post={url,date:'2026-12-24',title:'24학번 전필 대체과목',department:dept,files:0,body:'',html:'<img src="'+path+'">'}
const line='컴퓨터구조(NDGE12263) → 구조설계(NDGE99999)'
const sample={version:1,checkedAt:now,books:[],notices:[],selections:[],problems:[]}
const requestFor=image=>async (u,options)=>{
  assert.equal(options.redirect,'error')
  if (u===url) return new Response('BBS_SEQ=77777')
  if (u===new URL(path,url).href) return new Response(image)
  if (u===csPage) return new Response('<p>대체과목</p>')
  if (u===medicalList) return new Response('<tr><a data-itsp-view-link="345">기타</a><td class="td-date">2026-12-24</td></tr>')
  throw Error('offline')
}
async function collect(previous,enabled,image,ocr) {
  const pass=weeklyPass({enabled,previous,now,ocr})
  if(enabled) {pass.report.boardPages=1; pass.report.departmentPages=1}
  const academic=await collectAcademic(previous?.academic,{now,pass,request:requestFor(image),warn:()=>{},posts:[post],rows,laws:[]})
  return {...sample,academic,weekly:pass.report}
}

test('주간 판독 결과는 다음 일일 수집에도 유지하고 같은 주소에서 원본이 바뀌면 해제한다',async()=>{
  const weekly=await collect(null,true,'A',async()=>[line,line])
  assert.ok(validProgramFeed(weekly))
  assert.equal(weekly.weekly.applied,1)
  assert.equal(academicFor(weekly.academic,dept,2024).pairs[0].value.next,'NDGE99999')
  assert.equal(academicFor(weekly.academic,dept,2025).pairs.length,0)
  const daily=await collect(weekly,false,'A',()=>{throw Error('no daily OCR')})
  assert.deepEqual(daily.weekly,weekly.weekly)
  assert.deepEqual(academicFor(daily.academic,dept,2024),academicFor(weekly.academic,dept,2024))
  const changed=await collect(daily,false,'B')
  assert.equal(academicFor(changed.academic,dept,2024).pairs.length,0)
  assert.deepEqual(academicFor(changed.academic,dept,2024).review,[url])
  assert.equal(validProgramFeed({...weekly,weekly:{...weekly.weekly,held:5}}),false)
  assert.equal(validProgramFeed({...weekly,weekly:{...weekly.weekly,checkedAt:now+1}}),false)
})

test('두 인식 결과에서 학수번호 하나라도 다르거나 비공개인 글은 반영하지 않는다',async()=>{
  const denied=await collect(null,true,'A',async()=>[line,line.replace('12263','12268')])
  assert.equal(denied.weekly.held,1)
  assert.deepEqual(denied.weekly.reviewUrls,[url])
  assert.ok(validProgramFeed(denied))
  for (const reviewUrls of [[url,url],['https://example.com/fake'],[csPage+'4']])
    assert.equal(validProgramFeed({...denied,weekly:{...denied.weekly,reviewUrls}}),false)
  assert.deepEqual((await collect(denied,false,'A')).weekly,denied.weekly)
  assert.equal(academicFor(denied.academic,dept,2024).pairs.length,0)
  const read=publicReader(async()=>new Response('읽기 권한이 없습니다. BBS_SEQ=77777'))
  assert.equal(await read(post),undefined)
  for(const src of ['https://example.com/a.png','//www.kku.ac.kr'+path,'/admin','/directFile/attach/smartEditor/a.svg','data:text/html;base64,QQ=='])
    assert.throws(()=>imageRefs('<img src="'+src+'">',url))
  assert.deepEqual(imageRefs(post.html,url),[new URL(path,url).href])
})

test('용량이 큰 사진은 공지 조회 장애와 구분하여 공개 글 주소만 보완 점검에 넘긴다',async()=>{
  const pass=weeklyPass({enabled:true,now})
  const fallback=requestFor('image')
  const request=async(u,options)=>u===new URL(path,url).href
    ? new Response('large',{headers:{'Content-Length':'14544806'}}) : fallback(u,options)
  const warnings=[]
  const academic=await collectAcademic(null,{now,pass,request,warn:name=>warnings.push(name),
    posts:[{...post,body:line}],rows,laws:[]})
  assert.equal(warnings.some(s=>s.startsWith('학과 공지')),false)
  assert.deepEqual(pass.report.reviewUrls,[url])
  assert.equal(pass.report.scanned,0)
  assert.equal(academicFor(academic,dept,2024).pairs.length,0)
  const broken=publicReader(async()=>new Response('failed',{status:503}))
  await assert.rejects(()=>broken(post),/공개 자료 조회 실패/)
})

test('주간에는 추가 자료실·이전 페이지와 전공별 페이지를 읽고 일일 수집에서는 건너뛴다',async()=>{
  const posts=[],monitored=new Map(),calls=[]
  const read=async(menu,request,size,seq,host,page)=>{
    calls.push([menu,page])
    const b=[...archiveBoards,...boards,...extraBoards].find(b=>b.menu===menu && b.host===host)
    return {seq,site:b.site,rows:[]}
  }
  const request=async()=>new Response('<!--컨텐츠 위치--><p>공개 졸업요건 안내</p><!--/컨텐츠 위치-->')
  const warn=(n,e)=>{throw e}
  await weeklySources({pass:weeklyPass({enabled:false,now}),posts,monitored,read,request,now,warn})
  assert.equal(calls.length,0)
  const pass=weeklyPass({enabled:true,now})
  await weeklySources({pass,posts,monitored,read,request,now,warn})
  assert.equal(pass.report.departmentPages,departmentPages.length)
  assert.equal(calls.filter(([,p])=>p===1).length,archiveBoards.length)
  assert.equal(calls.filter(([,p])=>p===2).length,boards.length+extraBoards.length-1)
  assert.equal(posts.length,departmentPages.length)
  const yaml=readFileSync('.github/workflows/program-updates.yml','utf8')
  for(const schedule of ['37 21 * * *','0 0 * * 1']) assert.ok(yaml.includes("cron: '"+schedule+"'"))
})

test('서버에서 이미지와 스캔 PDF를 실제 OCR 엔진으로 판독한다',{skip:process.env.PROGRAM_WEEKLY!=='true'},async()=>{
  for (const format of ['PNG','PDF']) {
    const mock=spawnSync('python3',['-c',[
      'from PIL import Image, ImageDraw, ImageFont',
      'import sys, io',
      'i=Image.new("RGB",(900,200),"white")',
      'ImageDraw.Draw(i).text((50,40),"123456789",font=ImageFont.load_default(size=86),fill="black")',
      'buf=io.BytesIO()',
      'i.save(buf,format="'+format+'")',
      'sys.stdout.buffer.write(buf.getvalue())',
    ].join('\n')])
    assert.equal(mock.status,0)
    const results=await readScan(mock.stdout)
    for(const result of results) assert.ok(result.replace(/\s+/g,'').includes('123456789'))
  }
})
