import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { Parser } from 'htmlparser2'
import { archiveBoards, departmentPages } from '../src/features/schedule/data/schoolSources.ts'
import { articles } from './program-notices.mjs'
import { boards, extraBoards } from './program-boards.mjs'
import { bytes, content } from './program-cohorts.mjs'
import { compact } from './program-cohort-rules.mjs'
import { isCandidate } from './program-academic-rules.mjs'
import { readBoard } from '../server/school-board.mjs'

export const digestOf = s=>createHash('sha256').update(s).digest('hex')
const day=ms=>new Date(ms+9*3600000).toISOString().slice(0,10)
const referenceUrls=new Set(departmentPages.map(p=>p.url))

// 공개 글에 직접 포함된 학교 이미지와 제한된 크기의 인라인 이미지만 허용한다.
export function imageRefs(html,url) {
  const refs=new Set()
  new Parser({onopentag(tag,attrs) {
    if (tag!=='img') return
    const src=attrs.src??''
    if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(src) && src.length<=300000) {
      refs.add(src)
      return
    }
    const link=new URL(src,url)
    if (link.origin!==new URL(url).origin || link.username || link.password || link.search || link.hash ||
      !/^\/directFile\/attach\/(?:smartEditor|iWORKcms\/upload\/editor)\/[A-Za-z0-9_/-]+\.(?:png|jpe?g|webp)$/i.test(link.pathname))
      throw Error('공개 학교 이미지 경로 확인 필요')
    refs.add(link.href)
  }}).end(html)
  if (refs.size>6) throw Error('이미지 수 확인 필요')
  return [...refs]
}

export async function inlineMedia(post,request) {
  const images=[]
  const refs=imageRefs(post.html,post.url)
  for (const ref of refs) {
    const data=ref.startsWith('data:') ? Buffer.from(ref.split(',')[1],'base64') : await bytes(request,ref)
    images.push(data)
  }
  return images
}

export function readScan(data) {
  return new Promise((resolve,reject)=>{
    const child=spawn(process.platform==='win32'?'python':'python3',['-X','utf8','scripts/read-program-ocr.py'],
      {timeout:75000,windowsHide:true,stdio:['pipe','pipe','ignore']})
    let output=''
    child.on('error',reject)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',s=>{output+=s;if (output.length>600000) child.kill()})
    child.on('close',status=>{
      if (status!==0) return reject(Error('스캔 판독 보류'))
      try { resolve(JSON.parse(output)) } catch {reject(Error('스캔 결과 형식'))}
    })
    child.stdin.on('error',reject)
    child.stdin.end(data)
  })
}

// 직전 주간 작업의 통계를 일일 작업에서 새 점검 결과로 다시 기록하지 않는다.
export function weeklyPass({now,enabled,previous,ocr=readScan}) {
  const old=new Map(previous?.academic?.sources.map(s=>[s.url,s]))
  const report=enabled ? {checkedAt:now,boardPages:0,departmentPages:0,archivePosts:0,
    scanned:0,agreed:0,held:0,applied:0,reviewUrls:[]} : previous?.weekly
  const seen=new Map()
  async function recognize(data) {
    if (!enabled) return
    const key=digestOf(data)
    if (!seen.has(key)) {
      seen.set(key,(async()=>{
        report.scanned++
        try {
          const pair=await ocr(data)
          if (Array.isArray(pair) && pair.length===2 && pair.every(t=>typeof t==='string' && t.trim().length>0) &&
              compact(pair[0])===compact(pair[1])) {
            report.agreed++
            return pair[0]
          }
        } catch { /* OCR 오류가 일반 텍스트의 정상 수집을 중단하지 않게 한다. */ }
        report.held++
      })())
    }
    return seen.get(key)
  }
  function retain(url,digest) {
    const entry=old.get(url)
    if (!enabled && entry?.digest===digest) return entry
  }
  return {report,enabled,recognize,retain}
}

export async function weeklySources({posts,monitored,pass,now,request=fetch,read=readBoard,warn}) {
  if (!pass.enabled) return
  const today=day(now)
  const seen=new Set(posts.map(p=>p.url))
  const append=(post,host)=>{
    if (seen.has(post.url) || post.date>today) return
    seen.add(post.url)
    posts.push(post)
    if (monitored.has(host)) monitored.get(host).push(post)
  }
  const tasks=[]
  // 첫 페이지와 겹치는 고정 공지는 주소 기준으로 한 번만 읽는다.
  for (const b of [...boards,...extraBoards,...archiveBoards]) {
    if(b.menu===590) continue
    const page=archiveBoards.includes(b)?1:2
    tasks.push(async()=>{
      const data=await read(b.menu,request,50,b.seq,b.host,page)
      if (+data.site!==b.site || +data.seq!==b.seq) throw Error('자료실 번호 불일치')
      const list=articles(b,data.rows)
      pass.report.boardPages++
      for (const p of list) {
        if (seen.has(p.url) || !isCandidate(p.title+' '+(p.fileName??'')) &&
          !(/학번|요람|학사|교육과정|전공/.test(p.title) && isCandidate(p.body))) continue
        append(p,b.host)
        pass.report.archivePosts++
      }
    })
    tasks.at(-1).label=b.host+' '+b.menu
  }
  for (const {url,department} of departmentPages) {
    tasks.push(async()=>{
      const html=(await bytes(request,url)).toString()
      const section=html.match(/<!--\s*컨텐츠 위치\s*-->([\s\S]*?)<!--\s*\/컨텐츠 위치\s*-->/)?.[1]
      if (!section || !referenceUrls.has(url) || /접근\s*권한이\s*없|로그인\s*후\s*이용/.test(section)) throw Error('본문 확인 필요')
      const body=content(section).join('\n')
      if (!body && !/<img\b/i.test(section)) throw Error('빈 학과 페이지')
      append({department,url,title:department,date:today,html:section,body,reference:true,files:0},new URL(url).hostname.split('.')[0])
      pass.report.departmentPages++
    })
    tasks.at(-1).label=department+' '+new URL(url).searchParams.get('MENU_ID')
  }
  const run=async()=>{
    while (tasks.length) {
      const task=tasks.shift()
      try { await task() } catch(e) {warn('주간 점검 '+task.label,e)}
    }
  }
  await Promise.all([run(),run()])
  if (!pass.report.boardPages || !pass.report.departmentPages) throw Error('주간 추가 자료 조회 실패')
}
