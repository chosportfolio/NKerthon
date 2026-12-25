import { digestOf as hash, inlineMedia } from './program-weekly.mjs'
import { Parser } from 'htmlparser2'
import { initialRevisions, rulePage, watchTargets } from '../src/features/schedule/data/cohortUpdates.ts'
import { csPage, medicalList, medicalPost, validAcademicValue, validWorkbook } from '../src/features/schedule/data/academicUpdates.ts'
import { bytes, content, effectiveAppendix, effectiveCredits, readDocument } from './program-cohorts.mjs'
import { compact } from './program-cohort-rules.mjs'
import { parsePolicy, parseAnnouncement, isCandidate } from './program-academic-rules.mjs'
import { readWorkbook, workbookRows } from './program-workbook.mjs'

const registryRoot='https://rule.konkuk.ac.kr/lmxsrv/law/'
const schoolFile='https://www.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=1740&SITE_NO=2&BOARD_SEQ=18&BBS_SEQ='
const firstFile=schoolFile+'120132'
const dateOf=ms=>new Date(ms+9*3600000).toISOString().slice(0,10)
const baseRevision={...initialRevisions,414:3729}

async function linkedFiles(request,url) {
  const {origin,searchParams}=new URL(url)
  const html=(await bytes(request,url)).toString()
  // 공용 스크립트에 포함된 수정·삭제 권한 오류 문구와 실제 열람 제한 화면을 구별한다.
  if (!html.includes('BBS_SEQ') || !html.includes(searchParams.get('BBS_SEQ')) ||
      content(html).some(line=>/읽기권한|권한이없|로그인후이용/.test(line))) return
  const files=new Map()
  let id=''
  new Parser({
    onopentag(name,a) {
      if (name!=='a' || !/^\d{1,12}$/.test(a['data-fileseq'])) return
      if (!['SITE_NO','BOARD_SEQ','BBS_SEQ'].every(k=>a['data-'+k.replace('_','').toLowerCase()]===searchParams.get(k))) return
      id=a['data-fileseq']
      files.set(id,'')
    },
    ontext(s) {if (id) files.set(id,files.get(id)+compact(s))},
    onclosetag(s) {if (s==='a') id=''},
  }).end(html)
  return [...files].map(([seq,name])=>{
    const q=new URLSearchParams({FILE_SEQ:seq})
    for(const key of ['SITE_NO','BOARD_SEQ','BBS_SEQ']) q.set(key,searchParams.get(key))
    return {name,url:origin+'/ajaxFile/FR_SVC/FileDown.do?'+q}
  })
}

async function latestWorkbook(posts,prior,request,today,warn) {
  const byId=url=>Number(new URL(url).searchParams.get('BBS_SEQ'))
  const candidates=[...new Map(posts.map(p=>[p.url,p])).values()].filter(p=>p.url.startsWith(schoolFile) && p.date<=today && p.files &&
    /수강신청|강의시간표|명칭변경/.test(compact(p.title)) && !/예고|개정안|예시/.test(p.title) &&
    byId(p.url)>=byId(prior?.url??firstFile))
  const fallback=prior ?? {url:firstFile,date:'2026-08-13'}
  if(!candidates.some(p=>p.url===fallback.url)) candidates.push(fallback)
  for (const {url,date} of candidates.sort((a,b)=>byId(b.url)-byId(a.url))) {
    try {
      const files=await linkedFiles(request,url)
      if (!files) throw Error('명칭변경 공지 공개 여부')
      const books=files.filter(f=>/명칭변경.*\.xlsx/i.test(f.name))
      if (!books.length && url!==fallback.url) continue
      if (books.length!==1) throw Error('명칭변경 취합본 확인 필요')
      const rows=workbookRows(readWorkbook(await bytes(request,books[0].url)))
      const next={url,date,rows}
      const keys=new Set(rows.map(r=>JSON.stringify([r[0],r[1],r[2],r[4]])))
      if (!validWorkbook(next) || prior?.rows.some(r=>!keys.has(JSON.stringify([r[0],r[1],r[2],r[4]]))) ||
          rows.some(r=>r[1]>Number(today.slice(0,4))+1)) throw Error('학수번호 누락·연도 확인 필요')
      return next
    } catch(e) {warn('교과목 명칭변경 '+byId(url),e)}
  }
  return prior
}

async function medicalLaw(request,old) {
  const html=(await bytes(request,registryRoot+'lawFullView.do?SEQ=414')).toString()
  const current=html.match(/<option\b[^>]*selected[^>]*value="(\d+)"[^>]*>\s*<script[^>]*>showDate\('(\d{8})'/i)
  if (!current || +current[1]<old) throw Error('의과대학 판본')
  const url=rulePage(414,+current[1])
  const lines=content((await bytes(request,url)).toString())
  if (!lines.join('').includes('의과대학')) throw Error('의과대학 표제')
  return {seq:414,id:+current[1],date:current[2].replace(/(\d{4})(\d\d)(\d\d)/,'$1-$2-$3'),url,lines}
}

async function medicalBoard(request) {
  const html=(await bytes(request,medicalList)).toString()
  const posts=[]
  for (const [line] of html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)) {
    const link=line.match(/data-itsp-view-link="(\d+)">([\s\S]*?)<\/a>/)
    const date=line.match(/td-date">(\d{4}-\d\d-\d\d)/)?.[1]
    if (!link || !date) continue
    posts.push({date,url:medicalPost+link[1],title:content(link[2]).join(''),department:'의과대학'})
  }
  if(!posts.length) throw Error('의과대학 공개 게시판 형식')
  return posts
}

async function readPost(post,request,decode,pass) {
  if(post.url.startsWith(medicalPost)) {
    const html=(await bytes(request,post.url)).toString()
    const body=html.match(/class="board-view-con view-content">([\s\S]+?)<div class="board-view-bot"/)?.[1]
    if(!body || /접근 권한이 없습니다/.test(body)) return
    return {body:content(body).join('\n'),blocked:/<img\b|[Ff]ileDown|attachment/i.test(body)}
  }
  const files=post.reference ? [] : await linkedFiles(request,post.url)
  if (!files) return
  const texts=[post.body],hashes=[],media=[]
  let blocked=!!post.shortened || files.length!==post.files || files.length>4
  if (/<img\b/i.test(post.html)) {
    try {
      const images=await inlineMedia(post,request)
      if (!images.length) blocked=true
      for(const data of images) {hashes.push(hash(data)); media.push(data)}
    } catch(e) {
      if (!/이미지|크기 초과/.test(e.message)) throw e
      blocked=true
    }
  }
  for(const f of files.slice(0,4)) {
    if (!/\.(hwpx?|pdf|xlsx|png|jpe?g)(?:$|\()/i.test(f.name)) {blocked=true;continue}
    // 학과 게시판의 대용량 요람 사본은 본교 요람 수집기와 중복된다.
    // CMS가 파일명 옆에 표시한 바이트 수와 식별자로 교체 여부를 추적한다.
    const reported=Number(f.name.match(/\(([\d,]+)KB\)$/i)?.[1]?.replaceAll(',',''))
    if (/요람.*\.pdf/i.test(f.name) && reported>16*1024*1024) {
      blocked=true
      hashes.push(hash(f.name+f.url))
      continue
    }
    let data
    try {data=await bytes(request,f.url)}
    catch (e) {
      if (/크기 초과/.test(e.message)) {blocked=true;hashes.push(hash(f.name+f.url));continue}
      data=await bytes(request,f.url)
    }
    hashes.push(hash(data))
    if (/\.(png|jpe?g)(?:$|\()/i.test(f.name)) {media.push(data);continue}
    try {
      const text=/\.xlsx/i.test(f.name)
        ? readWorkbook(data).flatMap(s=>s.rows.map(r=>r.join(' '))).join('\n')
        : decode(data).body
      if (/\.pdf/i.test(f.name) && compact(text).length<20) media.push(data)
      else texts.push(text)
    } catch {
      if (data.subarray(0,5).toString()==='%PDF-') media.push(data)
      else blocked=true
    }
  }
  const body=texts.join('\n')
  const digest=hash(JSON.stringify([post.title,post.html??'',body,hashes,!!(blocked || media.length)]))
  const scanned=[]
  if (!blocked && media.length && pass?.enabled) {
    for(const data of media) {
      const text=await pass.recognize(data)
      if (!text) break
      scanned.push(text)
    }
  }
  return {blocked:blocked || scanned.length!==media.length,body:[body,...scanned].join('\n'),digest,
    media:media.length>0,hashes}
}

// 같은 원문을 특수 학번과 전체 학과 수집기에서 공유한다. 판독 결과 본문은 외부로 보내지 않는다.
export function publicReader(request=fetch,decode=readDocument,pass) {
  const shared=new Map()
  return async (post,remember=false)=>{
    if (shared.has(post.url)) return shared.get(post.url)
    const doc=await readPost(post,request,decode,pass)
    if (!doc) return
    doc.digest??=hash(JSON.stringify([post.title,post.html??'',doc.body,doc.hashes,doc.blocked]))
    if (doc.media && doc.blocked) doc.prior=pass?.retain(post.url,doc.digest)
    if (remember) shared.set(post.url,doc)
    return doc
  }
}

// 3836호 글로컬 별표 2의 단순 행. 타 학과 개정 시 기존 학과의 상세 내규를 지우지 않는다.
function baselineRow(label,values) {
  const cells=values.join('/')
  if (['산업디자인학','실내디자인학','시각영상디자인학','미디어콘텐츠학','조형예술학','바이오메디컬공학'].includes(label))
    return cells==='X/X/O/X/-/-/-/-/-/-/-/'
  if (['경찰학','유아교육학','간호학','식품학','골프산업학','뷰티화장품학'].includes(label))
    return cells.replace(/-$/,'')==='X/O/X/X/-/-/-/-/-/-/-/'
  if (label==='패션디자인학') return cells==='O/X/O/X/-/-/-/-/-/-/-/택1'
  return ['반도체전공','이차전지전공','빅데이터전공','다문화한국어교육전공','사회복지상당심리전공','창업경영전공']
    .includes(label) && cells==='X/O/X/X/700/80/5/265/600/5급//'
}

export function parseLaw({seq,id,lines,date,appendix},rows,today) {
  const text=compact(lines.join(''))
  const active=seq===193 ? effectiveAppendix(text,date,today) : effectiveCredits(text,date,today)
  const rules=[]
  if (active) for (const line of lines) {
    if (!isCandidate(line) || !/학번|입학생|입학자/.test(line)) continue
    rules.push(...parsePolicy({body:line,rows}))
  }
  if (seq!==193 || !appendix || !active || id<=initialRevisions[193] ||
      !/제3조\(졸업요건\).{0,190}졸업요건중1가지를충족/.test(text)) return rules
  // 머리글은 parseAppendix가 이미 확인했다. 학과명이 일치하고 각주·기타 조건이 없는 변경 행만 반영한다.
  const {cells}=appendix
  const normalize=s=>compact(s).replace(/[·‧]/g,'').replace(/^유아교육과$/,'유아교육학').replace(/학과$/,'학')
  for (const {year,department} of rows) {
    if(watchTargets.some(t=>t.year===year && t.department===department)) continue
    const matches=cells.filter(([col,r,,,v])=>col>0 && col<=3 && r>=2 && normalize(v)===normalize(department))
    if(matches.length!==1) continue
    const [,row]=matches[0]
    const rowCells=cells.filter(([c,r,w,h])=>r===row && c>=4 && c<=15 && w===1 && h===1)
    const values=Array.from({length:12},(_,i)=>compact(rowCells.find(([c])=>c===i+4)?.[4]??'?'))
    if (baselineRow(normalize(department),values)) continue
    if (rowCells.length!==12 || values.slice(0,3).some(v=>!['O','X'].includes(v)) ||
        values[3]!=='X' || values.slice(10).some(v=>v && v!=='-' && v!=='택1')) continue
    const marks=values.slice(4,10)
    if (marks.some((s,i)=>!/^(-|\d{1,3}(\.5)?)$/.test(i===5?s.replace(/급$/,''):s))) continue
    const value={kind:'assessment',options:['졸업논문','졸업시험','졸업작품'].filter((_,i)=>values[i]==='O'),
      scores:Object.fromEntries(['TOEIC','iBT','IELTS','TEPS','JPT','HSK'].flatMap((k,i)=>
        marks[i]==='-' ? [] : [[k,Number(marks[i].replace(/급$/,''))]]))}
    if (validAcademicValue(value)) rules.push({year,department,value})
  }
  return rules
}

export async function collectAcademic(previous,{posts,rows,laws,now,warn,request=fetch,decode=readDocument,pass,
  readPublic=publicReader(request,decode,pass)}) {
  const today=dateOf(now)
  const sources=new Map(previous?.sources.map(s=>[s.url,s]))
  const coverage={}
  for(const {year} of rows) coverage[year]=(coverage[year]??0)+1
  const workbook=await latestWorkbook(posts,previous?.workbook,request,today,warn)
  let medicine=previous?.medicine??3729
  try {
    const med=await medicalLaw(request,medicine)
    medicine=med.id
    laws.push(med)
  } catch(e) {warn('의과대학 시행세칙',e)}
  for (const law of laws) {
    const {seq,id,url,date,lines,appendix}=law
    const digest=hash(JSON.stringify([lines,appendix?.body]))
    const prefix=registryRoot+'lawFullContent.do?SEQ='+seq+'&'
    const old=[...sources.values()].find(s=>s.url.startsWith(prefix))
    if (old) sources.delete(old.url)
    const rules=parseLaw(law,rows,today)
    const review=id!==baseRevision[seq] || Boolean(old && old.digest!==digest)
    sources.set(url,{url,date,digest,review,rules})
  }
  try {
    const body=content((await bytes(request,csPage)).toString()).join('\n')
    if (!/대체|명칭변경/.test(body)) throw Error('컴퓨터공학과 교과목 변경 안내')
    const before=sources.get(csPage),digest=hash(body)
    const changed=before && before.digest!==digest
    sources.set(csPage,{url:csPage,date:changed?today:before?.date??today,digest,review:!!changed || !!before?.review,
      rules:body.split('\n').flatMap(line=>parsePolicy({body:line,department:'컴퓨터공학과',rows}))})
  } catch(e) {warn('컴퓨터공학과 대체과목표',e)}
  try { posts.push(...await medicalBoard(request)) } catch(e) {warn('의과대학 공지',e)}
  const queue=[...new Map(posts.map(p=>[p.url,p])).values()].filter(p=>
    p.date<=today && (p.reference || sources.has(p.url) || isCandidate(p.title) ||
      (isCandidate(p.body??'') && /교육과정|교과목|전공|학사|학번/.test(p.title))))
  const run=async()=>{
    while (queue.length) {
      const p=queue.shift(),{url,date}=p
      const old=sources.get(url)
      try {
        const doc=await readPublic(p)
        const digest=doc?.digest ?? hash(JSON.stringify([p.title,p.html??'',null,null,null]))
        // 판독하지 못한 첨부의 주소나 본문 대신 검증된 학교 게시물 주소만 보완 점검에 넘긴다.
        if (pass?.enabled && doc?.blocked) pass.report.reviewUrls.push(url)
        if (doc?.prior?.rules.length) continue
        const department=['학사공지','평생교육학부','의과대학','국제교류'].includes(p.department)?'':p.department
        const rules=doc && !doc.blocked ? parseAnnouncement({title:p.title,body:doc.body,department,rows}) : []
        const changed=old ? old.digest!==digest : !!previous && !p.reference && (!pass?.enabled || p.date>=dateOf(now-7*86400000))
        if (pass?.enabled && rules.length && (changed || !old?.rules.length)) pass.report.applied+=rules.length
        const review=!rules.length && (changed || !!old?.review || !!old?.rules.length)
        if (review && old?.rules.length) for (const {department,year} of old.rules)
          rules.push({department,year,value:{kind:'review'}})
        sources.set(url,{url,date:p.reference && old && !changed ? old.date : date,digest,review,rules})
      } catch(e) {
        warn('학과 공지 '+new URL(url).hostname.split('.')[0]+' '+url.split('=').at(-1),e)
        if (!old) sources.set(url,{url,date,digest:hash(p.title),review:true,rules:[]})
      }
    }
  }
  await Promise.all([run(),run()])
  if (pass?.enabled) pass.report.reviewUrls.sort()
  return {medicine,coverage,...(workbook && {workbook}),sources:[...sources.values()].sort((a,b)=>a.url.localeCompare(b.url))}
}
