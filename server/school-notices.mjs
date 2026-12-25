import { Parser } from 'htmlparser2'
import { boardLink, origin, readBoard } from './school-board.mjs'

// Only these public GLOCAL boards are fetched. No visitor-supplied URL or query
// is forwarded to the school. Each board has its own last successful snapshot.
export const schoolBoards = [
  [1740,18,'학사'], [1750,1,'장학'], [1790,22,'일반'], [1770,19,'취업·창업'],
  [1820,24,'행사'], [1850,27,'공모전'], [1800,23,'채용'], [1760,20,'국제교류'],
  [1810,33,'뉴스'], [1780,21,'입찰'],
].map(([menu,seq,name])=>({menu,seq,name,url:boardLink(menu)}))

const block = new Set(['div','p','br','li','tr','hr','h1','h2','h3','h4','h5','h6'])
const hidden = new Set(['script','style','noscript','template','iframe','object','svg','head'])
export function articleContent(html) {
  const words = []
  const images = []
  let skip = 0
  const parser = new Parser({
    onopentag(name,attrs) {
      if (hidden.has(name)) skip++
      if (skip) return
      if (block.has(name)) words.push('\n')
      if (name === 'td' || name === 'th') words.push('  ')
      if (name === 'img' && attrs.src && images.length < 4) {
        try {
          const src = new URL(attrs.src,origin)
          if (src.origin === origin && !src.username && !src.password && !src.search && !src.hash &&
              /^\/directFile\/attach\/smartEditor\/[\w/.-]+\.(png|jpe?g|webp|gif)$/i.test(src.pathname)) {
            if (!images.includes(src.href)) images.push(src.href)
          }
        } catch { /* Invalid images remain accessible through the source link. */ }
      }
    },
    ontext(value) { if (!skip) words.push(value.replace(/\s+/g,' ')) },
    onclosetag(name) {
      if (hidden.has(name)) skip--
      if (!skip && block.has(name)) words.push('\n')
    },
  })
  parser.end(String(html ?? '').slice(0,300000))
  const text = words.join('').replace(/[\t ]+/g,' ').replace(/ *\n[ \n]*/g,'\n').trim()
  return {body:text.slice(0,12000),shortened:text.length>12000 || String(html ?? '').length>300000,images}
}

export function publicArticles(board,{rows,contents}) {
  const results = new Map()
  for (const r of rows) {
    if (r?.OPEN_YN !== 'Y' || r.SECRET_YN !== 'N' || Number(r.SITE_NO)!==2 || Number(r.BOARD_SEQ)!==board.seq) continue
    const id = String(r.BBS_SEQ)
    const title = String(r.SUBJECT ?? '').replace(/\s+/g,' ').trim().slice(0,300)
    const date = String(r.WRITE_DATE ?? '').trim().replaceAll('.','-')
    if (!/^\d{1,12}$/.test(id) || !title || !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date))) continue
    const time = String(r.WRITE_DT ?? '').match(/\b(\d{2}:\d{2}:\d{2})/)?.[1] ?? '00:00:00'
    const key = board.menu+'-'+id
    const params = new URLSearchParams({MENU_ID:board.menu,CONTENTS_NO:/^\d+$/.test(contents) ? contents : '',
      SITE_NO:2,P_TAB_NO:'',TAB_NO:'',BOARD_SEQ:board.seq,BOARD_CATEGORY_NO:'',BBS_SEQ:id,pageNo:1})
    results.set(key,{
      key,menu:board.menu,category:board.name,title,date,time,
      author:String(r.WRITER_NM ?? '').trim().slice(0,48),
      pinned:r.TOP_NOTICE_YN==='Y',files:Math.max(0,Number(r.FILE_CNT)||0),
      url:origin+'/cms/FR_CON/BoardView.do?'+params,
      ...articleContent(r.CONTENTS || r.SUB_CONTENTS),
    })
  }
  if (rows.length && !results.size && rows.some(r=>r?.OPEN_YN!=='N' && r?.SECRET_YN!=='Y')) {
    throw Error('공개 공지 형식을 확인할 수 없습니다.')
  }
  return [...results.values()]
}

const interval = 15*60000
export function createSchoolNotices(db,request = fetch, clock = Date.now) {
  db.exec('CREATE TABLE IF NOT EXISTS school_notice_cache (menu INTEGER PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)')
  const save = db.prepare('INSERT OR REPLACE INTO school_notice_cache (menu,data,updated) VALUES(?,?,?)')
  const cache = new Map()
  for (const row of db.prepare('SELECT * FROM school_notice_cache').all()) {
    try {
      const list = JSON.parse(row.data)
      if (Array.isArray(list)) cache.set(row.menu,{list,updated:row.updated})
    } catch { /* Rebuild this board on first load. */ }
  }
  const retries = new Map()
  let pending
  let latest
  function snapshot() {
    if (latest) return latest
    const items = []
    const boards = schoolBoards.map(({name,menu,url})=>{
      const entry = cache.get(menu)
      for (const {body,images,shortened,...article} of entry?.list ?? []) {
        items.push({...article,hasImages:images.length>0})
      }
      return {name,menu,url,updated:entry?.updated ?? null,failed:retries.has(menu)}
    })
    items.sort((a,b)=>b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || b.key.localeCompare(a.key))
    latest = {boards,items}
    return latest
  }
  async function refresh() {
    if (pending) return pending
    const queue = schoolBoards.filter(({menu}) => {
      const entry = cache.get(menu)
      return (!entry || clock()-entry.updated>=interval) && clock()>=(retries.get(menu)??0)
    })
    if (!queue.length) return snapshot()
    async function run() {
      while (queue.length) {
        const board = queue.shift()
        try {
          const result = await readBoard(board.menu,request,25,board.seq)
          const list = publicArticles(board,result)
          const updated = clock()
          save.run(board.menu,JSON.stringify(list),updated)
          cache.set(board.menu,{list,updated})
          retries.delete(board.menu)
        } catch {
          retries.set(board.menu,clock()+180000)
        }
        latest = undefined
      }
    }
    // Bound the number of simultaneous requests even on a cold start.
    pending = Promise.all([run(),run()]).then(snapshot).finally(()=>{pending=undefined})
    return pending
  }
  function list() {
    if (!cache.size) return refresh()
    void refresh().catch(()=>console.warn('[학교 공지] 갱신 실패'))
    return {...snapshot(),refreshing:Boolean(pending)}
  }
  function detail(key) {
    if (!/^\d{4}-\d{1,12}$/.test(key)) return
    return cache.get(Number(key.slice(0,4)))?.list.find(article=>article.key===key)
  }
  return {list,detail,refresh,snapshot}
}
