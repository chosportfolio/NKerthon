import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { readBoard } from '../server/school-board.mjs'
import { allProgramRows, validProgramFeed } from '../src/features/schedule/data/programUpdates.ts'
import { handbookSources } from '../src/features/schedule/data/graduationRequirementData.ts'
import seed from '../server/program-seed.json' with {type:'json'}
import { boards, extraBoards } from './program-boards.mjs'
import { collectAcademic, publicReader } from './program-academic.mjs'
import { weeklyPass, weeklySources } from './program-weekly.mjs'
import { articles, isRelevant, parseNotices, parseSelection } from './program-notices.mjs'
import { readAttachments, buildBook } from './program-handbooks.mjs'
import { collectCohorts } from './program-cohorts.mjs'

const id = item => Number(new URL(item.url).searchParams.get('BBS_SEQ'))
const byNewest = (a,b) => b.date.localeCompare(a.date) || id(b)-id(a)
const term = item => item.year+'-'+item.semester
const known = new Set(Object.keys(handbookSources).map(Number))

async function readArticles(board,search='전공') {
  const request = (url,opts) => {
    if (board.menu === 1740 && opts.body) opts.body.set('SEARCH',search)
    return fetch(url,opts)
  }
  const fetchList = () => readBoard(board.menu,request,50,board.seq,board.host)
  const data = await fetchList().catch(fetchList)
  const list = articles(board,data.rows)
  if (Number(data.site) !== board.site || (!list.length && !(board.menu===1740 && search!=='전공' && !data.rows.length))) throw Error('공개 글 또는 게시판 식별자 확인 필요')
  return list.sort(byNewest)
}

export async function collectPrograms(previous, {read=readArticles, attachments=readAttachments, targets=boards, watch=collectCohorts, weekly=false, now=Date.now()}={}) {
  if (previous && !validProgramFeed(previous)) throw Error('이전 자료의 형식 확인 필요')
  const books = new Map(previous?.books.map(item=>[item.year,item]))
  const selections = new Map(previous?.selections.map(item=>[term(item),item]))
  const notices = new Map()
  for (const note of previous?.notices ?? []) {
    if (!notices.has(note.url)) notices.set(note.url,[])
    notices.get(note.url).push(note)
  }
  const problems = new Set()
  const warn = (name,error) => {
    problems.add(name)
    console.warn('[확인 필요]',name,error.message)
  }
  const monitored = new Map()
  const posts=[], laws=[]
  let successes = 0
  async function update(board) {
    const list = await read(board)
    if (['nursing','kle'].includes(board.host)) monitored.set(board.host,list)
    if (board.menu!==590) posts.push(...list)
    if (board.menu === 590) {
      const years = new Set()
      for (const post of list) {
        const y = Number(post.title.match(/(20\d\d)\s*학년도.*요람/)?.[1])
        if (!y || y < 2025 || years.has(y)) continue
        years.add(y)
        try {
          const lastBook = books.get(y)
          const old = lastBook?.source ?? handbookSources[y]
          if (old && id(old) > id(post)) throw Error('최신 요람이 목록에서 누락됨')
          const docs = await attachments(post.url,y)
          const book = buildBook(docs,y)
          if (lastBook?.rows.some(d=>!book.rows.some(r=>r.department===d.department))) throw Error('기존 학과 누락')
          if (known.has(y) && id(handbookSources[y]) === id(post)) {
            // 내장본과 같은 요람은 내려보내지 않는다. 게시글 번호가 같아도 PDF 본문은 재대조한다.
            const baseline = readFileSync('chatbot/kku_data/extra/yoram.jsonl','utf8').trim().split('\n').map(JSON.parse)
            if (JSON.stringify(buildBook(baseline,y)) === JSON.stringify(book)) {
              books.delete(y)
              continue
            }
          }
          books.set(y,book)
        } catch(error) { warn(y+'학년도 요람',error) }
      }
      if (!years.has(Math.max(...known,...books.keys()))) throw Error('최신 요람 조회 실패')
    } else if (board.menu === 1740) {
      const seen = new Set()
      for (const post of list) {
        try {
          const notice = parseSelection(post)
          if (!notice || seen.has(term(notice))) continue
          seen.add(term(notice))
          const previous = selections.get(term(notice))
          if (!previous || id(previous) <= id(notice)) selections.set(term(notice),notice)
        } catch(error) { warn('선발 공지 '+id(post),error) }
      }
      if (!seen.size) throw Error('학사공지 선발 표 확인 필요')
    } else {
      for (const post of list) {
        // 이미 수정·종료된 글은 식별자가 같아도 본문에서 다시 추출한다.
        if (notices.has(post.url) && !isRelevant(post)) {
          if (post.body.trim() && !post.shortened) notices.delete(post.url)
          continue
        }
        if (!isRelevant(post)) continue
        if (post.date < '2026-01-01' && !notices.has(post.url) &&
          !/부전공이수관련|다전공이수기준|부전공이수기준|다전공필수|부전공필수/.test(post.title.replace(/\s/g,''))) continue
        try {
          let next = parseNotices(post)
          if (post.files && !/요람/.test(post.fileName ?? '') && (/\.pdf/i.test(post.fileName ?? '') || post.body.length < 120 || /이수기준|이수요건|졸업요건|전공필수/.test(post.title.replace(/\s/g,'')))) {
            const pdf = await attachments(post.url)
            if (pdf) {
              const fromPdf = parseNotices({...post,body:pdf})
              const extra = fromPdf.filter(n=>n.topic !== 'review' && !next.some(v=>v.role===n.role && v.topic===n.topic))
              if (extra.length) next = [...next.filter(n=>n.topic !== 'review'),...extra]
            }
          }
          if (!next.length) {
            if (notices.has(post.url)) problems.add(board.department)
            continue
          }
          const old = notices.get(post.url) ?? []
          // 수정 공지에서 수치가 불명확해진 경우 마지막 검증 수치와 확인 안내를 함께 제공한다.
          const retained = old.filter(n => ['primary','credits'].includes(n.topic) &&
            !next.some(v => v.role === n.role && v.topic === n.topic && v.department === n.department))
          notices.set(post.url,[...retained,...next])
          if (retained.length) problems.add(board.department)
        } catch(error) { warn(board.department,error) }
      }
    }
    successes++
  }
  // PDF 텍스트 추출이 끝난 뒤 학교 게시판의 요청 제한 시간을 시작한다.
  for (const board of targets.filter(b=>b.menu===590)) {
    try { await update(board) } catch(error) { warn(board.department,error) }
  }
  const queue = targets.filter(b=>b.menu!==590)
  async function run() {
    while (queue.length) {
      const board = queue.shift()
      try { await update(board) } catch(error) { warn(board.department,error) }
    }
  }
  await Promise.all([run(),run()])
  if (!successes) throw Error('수집 실패. 기존 자료를 유지합니다.')
  const full=targets===boards && read===readArticles
  const pass=weeklyPass({now,previous,enabled:full && weekly})
  const readPublic=full ? publicReader(fetch,undefined,pass) : undefined
  await weeklySources({posts,monitored,pass,now,warn})
  const cohorts = ['nursing','kle'].every(host=>targets.some(b=>b.host===host))
    ? await watch(previous?.cohorts,monitored,{now,warn,readPublic,onLaw:law=>laws.push(law)}) : previous?.cohorts
  const publishedBooks=[...books.values()].sort((a,b)=>a.year-b.year)
  let academic=previous?.academic
  if(full) {
    const general=boards.find(b=>b.menu===1740)
    for (const [board,search] of [...extraBoards.map(b=>[b,'']), ...['','수강신청','졸업','대체','학칙'].map(q=>[general,q])]) {
      try {posts.push(...await read(board,search))}
      catch(e) {warn(board.department+' '+board.menu+' '+search,e)}
    }
    academic=await collectAcademic(academic,{posts,rows:allProgramRows(publishedBooks),laws,now,warn,pass,readPublic})
  }
  const data = {version:1,checkedAt:now,...(pass.report && {weekly:pass.report}),...(cohorts && {cohorts}),...(academic && {academic}),books:publishedBooks,
    selections:[...selections.values()].sort((a,b)=>term(a).localeCompare(term(b))),
    notices:[...notices.values()].flat().sort((a,b)=>byNewest(a,b) || a.url.localeCompare(b.url)),
    problems:[...problems].sort()}
  if (!validProgramFeed(data) || Buffer.byteLength(JSON.stringify(data)) > 1500000) throw Error('자동 갱신 자료 검증 실패')
  return data
}

if (import.meta.main) {
  const output = 'tmp/program-updates.json'
  const previous = existsSync(output) ? JSON.parse(readFileSync(output,'utf8')) : seed
  const data = await collectPrograms(previous,{weekly:process.env.PROGRAM_WEEKLY==='true'})
  mkdirSync(dirname(output),{recursive:true})
  writeFileSync(output+'.tmp',JSON.stringify(data)+'\n')
  renameSync(output+'.tmp',output)
  console.log('요람 변경',data.books.length,'선발 학기',data.selections.length,'적용 안내',data.notices.length,'확인 필요',data.problems.length)
}
