import { applyProgramFeed, validProgramFeed } from '../src/features/schedule/data/programUpdates.ts'
import bundled from './program-seed.json' with { type:'json' }

// 공개 규칙만 있는 전용 브랜치. 요청자의 헤더, 학과, 성적, 쿠키를 전송하지 않는다.
const endpoint = 'https://raw.githubusercontent.com/chosportfolio/NKerthon/program-updates/programs-v1.json'
export async function readProgramFeed(request = fetch) {
  const response = await request(endpoint,{redirect:'error',signal:AbortSignal.timeout(12000)})
  if (!response.ok) throw Error('규칙 응답 오류')
  const decoder = new TextDecoder()
  let bytes = 0, json = ''
  for await (const chunk of response.body) {
    if ((bytes += chunk.byteLength) > 1500000) throw Error('규칙 크기 초과')
    json += decoder.decode(chunk,{stream:true})
  }
  return JSON.parse(json + decoder.decode())
}

export function createProgramUpdates(db, load = readProgramFeed, clock = Date.now, fallback = bundled) {
  db.exec('CREATE TABLE IF NOT EXISTS program_updates (id INTEGER PRIMARY KEY, data TEXT NOT NULL, fetched INTEGER NOT NULL)')
  const save = db.prepare('INSERT OR REPLACE INTO program_updates (id,data,fetched) VALUES (1,?,?)')
  let current = validProgramFeed(fallback) ? fallback : null, next = 0, pending
  const row = db.prepare('SELECT data, fetched FROM program_updates WHERE id=1').get()
  if (row) {
    try {
      const cached = JSON.parse(row.data)
      if (validProgramFeed(cached) && (!current || cached.checkedAt >= current.checkedAt)) {
        current = cached
        next = row.fetched + 3600000
      }
    } catch { /* 손상된 저장본은 버리고 내장 요람을 사용한다. */ }
  }
  if (current) applyProgramFeed(current)
  function refresh() {
    if (pending) return pending
    if (clock() < next) return Promise.resolve(current)
    pending = Promise.resolve().then(load).then(data => {
      if (!validProgramFeed(data) || (current && data.checkedAt < current.checkedAt)) throw Error('규칙 검증 실패')
      if (!current || data.checkedAt > current.checkedAt) {
        save.run(JSON.stringify(data),clock())
        applyProgramFeed(data)
        current = data
      }
      next = clock() + 3600000
    }).catch(() => { next = clock()+900000 }).finally(() => { pending = undefined }).then(()=>current)
    return pending
  }
  return {refresh, snapshot:()=>current}
}
