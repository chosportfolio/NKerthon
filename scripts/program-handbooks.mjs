import { spawnSync } from 'node:child_process'
import { Parser } from 'htmlparser2'
import { parseHandbooks } from './handbook-tables.mjs'
import { applyHandbookMajors } from '../src/features/schedule/services/handbookMajors.ts'
import { normalizeDepartment } from '../src/features/schedule/utils/academicNames.ts'
import { validBook } from '../src/features/schedule/data/programUpdates.ts'

// 게시글에서 식별 번호만 가져온다. 첨부된 외부 주소, 파일명, HTML을 명령으로 사용하지 않는다.
export async function readAttachments(url, year, request = fetch) {
  const { origin, searchParams } = new URL(url)
  if (!/^https:\/\/[a-z0-9-]+\.kku\.ac\.kr$/.test(origin)) throw Error('학교 주소 확인 필요')
  const get = async (address, limit) => {
    const res = await request(address, {redirect:'error',signal:AbortSignal.timeout(45000)})
    if (!res.ok || Number(res.headers.get('content-length')) > limit) throw Error('첨부 조회 실패')
    const chunks = []
    let size = 0
    for await (const chunk of res.body) {
      if ((size += chunk.length) > limit) throw Error('첨부 크기 초과')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }
  const files = []
  let current
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name !== 'a' || !/^\d+$/.test(attrs['data-fileseq'])) return
      if (['SITE_NO','BOARD_SEQ','BBS_SEQ'].some(k => attrs['data-'+k.replace('_','').toLowerCase()] !== searchParams.get(k))) return
      current = {id:attrs['data-fileseq'],name:''}
    },
    ontext(text) { if (current) current.name += text },
    onclosetag(name) {
      if (name !== 'a' || !current) return
      if (/\.pdf(?:\s*\([^)]*\))?\s*$/i.test(current.name) && !files.includes(current.id)) files.push(current.id)
      current = undefined
    },
  })
  parser.end((await get(url, 2_000_000)).toString('utf8'))
  if (year && files.length !== 1) throw Error('학사요람 PDF 개수 확인 필요')
  if (files.length > 3) throw Error('첨부 PDF 범위 확인 필요')
  const texts = []
  for (const id of files) {
    const params = new URLSearchParams({FILE_SEQ:id})
    for (const key of ['SITE_NO','BOARD_SEQ','BBS_SEQ']) params.set(key,searchParams.get(key))
    const bytes = await get(origin+'/ajaxFile/FR_SVC/FileDown.do?'+params, 32*1024*1024)
    const proc = spawnSync(process.platform === 'win32' ? 'python' : 'python3',
      ['-X','utf8','scripts/read-program-pdf.py',...(year ? [String(year),url] : [])],
      {input:bytes,timeout:100000,windowsHide:true,encoding:'utf8',maxBuffer:12000000})
    if (proc.status !== 0) throw Error('PDF 추출 실패 ' + (proc.stderr ?? '').split('\n').at(-2)?.slice(0,90))
    const extracted = JSON.parse(proc.stdout)
    if (year) return extracted
    texts.push(extracted)
  }
  return texts.join('\n')
}

export function buildBook(documents, year) {
  const raw = documents.filter(d => d.metadata.year === year)
  const {sources,rows} = parseHandbooks(raw)
  const source = sources[year]
  if (!source) throw Error('학점표 없음')
  const text = raw.find(d => d.metadata.dept === '학사 안내').text.replace(/\s/g,'')
  // 앱이 해석할 수 있는 교양 표인지 확인한다. 바뀐 표를 전년도 기본값으로 채우지 않는다.
  if (!text.includes('기초교양:14학점이상') || !text.includes('심화교양:8학점이상') || !text.includes('소양:9학점이상')) {
    throw Error('교양 기준 확인 필요')
  }
  const index = Object.create(null)
  applyHandbookMajors(index,raw.map(d => JSON.stringify(d)).join('\n'),rows)
  const courses = Object.fromEntries(rows.filter(r => r.majorRequired).map(r =>
    [r.department, index[normalizeDepartment(r.department)]?.[year] ?? []]))
  const book = {year,source,rows,courses}
  if (!validBook(book)) throw Error('학과 누락 또는 전필 학점과 과목표 불일치')
  return book
}
