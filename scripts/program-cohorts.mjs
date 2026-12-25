import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { Parser } from 'htmlparser2'
import { initialRevisions, nursingPage, rulePage, validCohortWatch, watchTargets } from '../src/features/schedule/data/cohortUpdates.ts'
import { classifyText, compact, parseAppendix } from './program-cohort-rules.mjs'

const lawRoot = 'https://rule.konkuk.ac.kr/lmxsrv/'
const day = ms => new Date(ms + 9*3600000).toISOString().slice(0,10)
const dateKey = s => s.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')
const relevance = /졸업(?:요건|조건|심사|인정|시험|논문|학점|이수|기준|인증)|학칙개정|전공이수|최저이수|교육과정(?:변경|개편)|이수학점/
const board = cohort => cohort.year === 2017 ? 'nursing' : 'kle'

export function readDocument(bytes) {
  const p = spawnSync(process.platform === 'win32' ? 'python' : 'python3',['-X','utf8','scripts/read-cohort-document.py'],
    {input:bytes,encoding:'utf8',timeout:30000,windowsHide:true,maxBuffer:4000000})
  if (p.status!==0) throw Error('첨부 판독 실패')
  return JSON.parse(p.stdout)
}

export function content(html) {
  const text=[]
  let skip=0
  const hidden=new Set(['script','style','noscript'])
  new Parser({
    onopentag(name) {
      if (hidden.has(name)) skip++
      if (['p','li','br','tr','div','h2','h3'].includes(name)) text.push('\n')
    },
    ontext(s) { if (!skip) text.push(s) },
    onclosetag(name) { if (hidden.has(name)) skip-- },
  }).end(html)
  return text.join('').split('\n').map(compact).filter(Boolean)
}

export async function bytes(request,url,body) {
  const limit = body || url.includes('/ajaxFile/') ? 16*1024*1024 : 4*1024*1024
  const res=await request(url,{redirect:'error',signal:AbortSignal.timeout(22000),
    ...(body && {method:'POST',body:new URLSearchParams(body)})})
  if (!res.ok || Number(res.headers.get('content-length'))>limit) {
    await res.body?.cancel().catch(()=>{})
    throw Error(res.ok ? '공개 자료 크기 초과' : '공개 자료 조회 실패')
  }
  const chunks=[]
  let size=0
  for await (const chunk of res.body) {
    if ((size+=chunk.length)>limit) throw Error('공개 자료 크기 초과')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function article(post,request,decode) {
  // 목록의 공개 여부와 개별 읽기 권한을 모두 확인한다.
  const {origin,searchParams}=new URL(post.url)
  const html=(await bytes(request,post.url)).toString()
  if (/읽기\s*권한|권한이\s*없|로그인\s*후\s*이용/.test(html) || !html.includes('BBS_SEQ')) return null
  const texts=[post.title,post.body]
  if (post.shortened) return null
  if (post.files) {
    const ids = new Set()
    new Parser({onopentag(name,a) {
      if (name!=='a' || !/^\d{1,12}$/.test(a['data-fileseq'])) return
      if (['SITE_NO','BOARD_SEQ','BBS_SEQ'].every(k=>a['data-'+k.replace('_','').toLowerCase()]===searchParams.get(k))) {
        ids.add(a['data-fileseq'])
      }
    }}).end(html)
    if (ids.size!==post.files || ids.size>3) return null
    for (const id of ids) {
      const q = new URLSearchParams({FILE_SEQ:id})
      for (const k of ['SITE_NO','BOARD_SEQ','BBS_SEQ']) q.set(k,searchParams.get(k))
      texts.push(decode(await bytes(request,origin+'/ajaxFile/FR_SVC/FileDown.do?'+q)).body)
    }
  }
  if (/<img\b/i.test(post.html)) return null
  return texts.join('\n')
}

export function effectiveAppendix(text,revisionDate,today) {
  // 시행 날짜와 적용 대상이 단순한 부칙만 해석한다. 졸업 학기 제한이 있으면 그 시점까지 유보한다.
  const latest = compact(text).split('부칙').at(-1)
  const dates = [...latest.matchAll(/(20\d\d)년(\d{1,2})월(?:(\d{1,2})일)?(?:부터시행|졸업(?:예정자|대상자)?부터)/g)]
  if (!dates.length || revisionDate>today || /다만|예외|입학|소급|학번|첨단산업|라이프설계/.test(latest)) return false
  const when=([,y,m,d])=>y+'-'+m.padStart(2,'0')+'-'+(d??'1').padStart(2,'0')
  if (when(dates[0])>today) return false
  if (dates.length===1 && !/별표2는|별표2의/.test(latest)) return true
  const scope=latest.match(/별표2는(20\d\d)년(\d{1,2})월졸업(?:예정자|대상자)?부터/)
  return Boolean(scope && when(scope)<=today)
}

export function effectiveCredits(text,revisionDate,today) {
  const clause=compact(text).split('부칙').at(-1).split('[별표/서식파일]')[0]
  const rule=clause.match(/(20\d\d)년(\d{1,2})월(\d{1,2})일부터시행(?:한다)?\.?$/)
  if (!rule || /단,|다만|예외|유예|소급|경과조치|적용|부터시행.*부터시행/.test(clause)) return false
  return revisionDate<=today && rule[1]+'-'+rule[2].padStart(2,'0')+'-'+rule[3].padStart(2,'0')<=today
}

async function regulation(seq,watch,request,decode,today,add,replace,onLaw) {
  const html=async url=>(await bytes(request,url)).toString()
  const view=await html(lawRoot+'law/lawFullView.do?SEQ='+seq)
  const current=view.match(/<option\b[^>]*selected[^>]*value="(\d+)"[^>]*>\s*<script[^>]*>showDate\('(\d{8})'/i)
  if (!current || +current[1]<watch.revisions[seq]) throw Error('규정 판본 확인 필요')
  let appendix
  const id=Number(current[1])
  const url=rulePage(seq,id)
  const lines=content(await html(url))
  const text=lines.join('')
  if (!text.includes(seq===193?'졸업논문(시험)관련시행요강':'건국대학교학칙')) throw Error('규정 표제 변경')
  if (seq===193) {
    const details=await html(lawRoot+'law/lawRevisionInfo.do?SEQ_HISTORY='+id)
    const links=[...details.matchAll(/fileDown\('(\d+)',\s*'attach'\);">\s*\(별표\s*2\)\s*GLOCAL[^<]*졸업요건\.hwp\s*<\/a>/gi)]
    if (links.length!==1) throw Error('글로컬 별표 2 확인 필요')
    const doc=decode(await bytes(request,lawRoot+'fileDown.do',{FILE_SEQ:links[0][1],FILE_TYPE:'attach'}))
    const matches=parseAppendix(doc)
    appendix=doc
    const active=effectiveAppendix(text,dateKey(current[2]),today) &&
      /제3조\(졸업요건\).{0,190}졸업요건중1가지를충족/.test(text)
    for (const target of watchTargets.filter(t=>t.year===2026)) {
      const answer=matches.get(target.department)
      if (answer) add(target,url,active ? answer : 'review')
    }
  } else {
    const nurse=watchTargets.find(t=>t.year===2017)
    for (const line of lines) {
      if (!line.includes('간호학과') || !/전공필수|전필/.test(line)) continue
      const answer=classifyText(nurse,line)
      if (answer) add(nurse,url,effectiveCredits(text,dateKey(current[2]),today) ? answer : 'review')
    }
  }
  onLaw?.({seq,id,url,lines,date:dateKey(current[2]),appendix})
  watch.revisions[seq]=id
  replace('https://rule.konkuk.ac.kr/lmxsrv/law/lawFullContent.do?SEQ='+seq+'&')
}

// 각 출처를 독립적으로 재확인한다. 조회 오류나 목록에서 밀려난 공지는 이전 판정을 보존한다.
export async function collectCohorts(previous,lists,{now=Date.now(),request=fetch,decode=readDocument,warn=()=>{},onLaw,readPublic}={}) {
  const today=day(now)
  const watch={revisions:{...initialRevisions,...previous?.revisions}, entries:[]}
  const findings=new Map(watchTargets.map(t=>[t.department,[]]))
  const old=dept=>previous?.entries.find(e=>e.department===dept)
  const unavailable=new Set()
  const replaced=new Set()
  const replace=url=>replaced.add(url)
  const add=(target,url,result)=>findings.get(target.department).push({result,url})
  for (const seq of [193,409,410,411]) {
    try { await regulation(seq,watch,request,decode,today,add,replace,onLaw) }
    catch(error) {
      warn('졸업 규정 '+seq,error)
      unavailable.add(seq===193 ? 'kle' : 'nursing')
    }
  }
  const nurse=watchTargets.find(t=>t.year===2017)
  try {
    const lines=content((await bytes(request,nursingPage)).toString())
    if (!lines.join('').includes('간호학과졸업이수학점')) throw Error('간호학과 영역 표 확인 필요')
    for (const line of lines) {
      const answer=classifyText(nurse,'간호학과 '+line)
      if (answer) add(nurse,nursingPage,answer)
    }
    replace(nursingPage)
  } catch(error) { warn('간호학과 졸업이수학점',error); unavailable.add('nursing') }

  for (const host of ['kle','nursing']) {
    const targets=watchTargets.filter(t=>board(t)===host)
    if (!lists.has(host)) { unavailable.add(host); continue }
    for (const post of lists.get(host)) {
      if (post.url===nursingPage) continue // 학과 표는 위에서 입학연도별 문장으로 검사한다.
      const tracked=targets.filter(t=>old(t.department)?.url===post.url)
      const heading=compact(post.title)
      const body=compact(post.body ?? '')
      const mentions=targets.some(t=>body.includes(t.department)) && relevance.test(body)
      if (!post.reference && !tracked.length && ((!relevance.test(heading) && !mentions) || post.date>today ||
          (post.date<'2026-12-26' && !/(?:17|26)학(?:번|년도)|17년입학/.test(heading+body)))) continue
      try {
        const doc=readPublic ? await readPublic(post,true) : undefined
        const text=readPublic ? doc && !doc.blocked ? post.title+'\n'+doc.body : null : await article(post,request,decode)
        for (const target of targets) {
          if (post.reference && post.department!==target.department) continue
          const before=old(target.department)
          if (doc?.prior && before?.url===post.url && before.status==='applied') {
            add(target,post.url,before.result)
            continue
          }
          const answer=classifyText(target,text ?? post.title)
          if (answer) add(target,post.url,text ? answer : 'review')
          else if (tracked.includes(target)) add(target,post.url,'review')
        }
        replace(post.url)
      } catch(error) {
        warn(host+' 졸업 공지 '+new URL(post.url).searchParams.get('BBS_SEQ'),error)
        for (const target of targets) {
          if (!tracked.includes(target) && classifyText(target,post.title+' '+body)) add(target,post.url,'review')
        }
      }
    }
  }

  for (const target of watchTargets) {
    const before=old(target.department)
    const evidence=findings.get(target.department)
    if (before?.url && ![...replaced].some(s=>s.endsWith('&') ? before.url.startsWith(s) : before.url===s)) {
      evidence.push({url:before.url,result:before.result ?? 'review'})
    }
    const first=evidence[0]
    const conflict=evidence.find(e=>e.result==='review' || !isDeepStrictEqual(e.result,first.result))
    if (conflict) watch.entries.push({...target,status:'review',url:conflict.url})
    else if (unavailable.has(board(target))) watch.entries.push(before ?? {...target,status:'pending'})
    else if (first) watch.entries.push({...target,status:'applied',...first})
    else watch.entries.push({...target,status:'pending'})
  }
  if (!validCohortWatch(watch)) throw Error('학번별 졸업 규칙 검증 실패')
  return watch
}
