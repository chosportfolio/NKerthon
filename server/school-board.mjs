export const origin = 'https://www.kku.ac.kr'
export const boardLink = menu => origin+'/cms/FR_CON/index.do?MENU_ID='+menu

// Use only the hidden fields and public site cookies issued by this board's
// own listing form. No KUSTOM account data is passed to the university.
export async function readBoard(menu, request = fetch, limit = 15, expectedBoard, host = 'www', pageNo = 1) {
  if (!/^[a-z0-9-]+$/.test(host)) throw Error('학교 게시판 주소 확인 필요')
  const base = 'https://' + host + '.kku.ac.kr'
  const board = base + '/cms/FR_CON/index.do?MENU_ID=' + menu
  const signal = AbortSignal.timeout(12000)
  const agent = {'User-Agent':'KUSTOM/1.0 (+https://github.com/chosportfolio/NKerthon)'}
  const page = await request(board,{redirect:'error',signal,headers:{...agent,Accept:'text/html'}})
  if (!page.ok) throw Error('학교 게시판 HTTP '+page.status)
  const html = await page.text()
  const form = html.match(/<form\b[^>]*id=["']sendForm["'][^>]*>[\s\S]+?<\/form>/i)?.[0]
  if (!form) throw Error('학교 게시판 검색 양식 변경')
  const body = new URLSearchParams()
  for (const [tag] of form.matchAll(/<input\b[^>]*>/gi)) {
    const name = tag.match(/\bname=["'](\w+)["']/i)?.[1]
    if (name && /\btype=["']hidden["']/i.test(tag)) body.set(name,tag.match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '')
  }
  const seq = body.get('BOARD_SEQ')
  if (!/^\d+$/.test(seq ?? '') || (expectedBoard && seq !== String(expectedBoard))) throw Error('게시판 번호가 변경되었습니다.')
  for (const [k,v] of Object.entries({pageNo:String(pageNo),pagePerCnt:String(limit),SEARCH_FLD:'SUBJECT',SEARCH:''})) body.set(k,v)
  const cookies = page.headers.getSetCookie?.() ?? page.headers.getAll?.('Set-Cookie') ?? []
  const response = await request(base+'/ajax/FR_SVC/BBSViewList2.do',{
    method:'POST',redirect:'error',body,signal,
    headers:{...agent,'X-Requested-With':'XMLHttpRequest',Referer:board,Cookie:cookies.map(cookie=>cookie.split(';')[0]).join('; ')},
  })
  if (!response.ok) throw Error('학교 공지 목록 HTTP '+response.status)
  const rows = (await response.json()).data?.list
  if (!Array.isArray(rows)) throw Error('게시판 목록 형식 변경')
  return {rows,seq,site:body.get('SITE_NO'),contents:body.get('CONTENTS_NO') || ''}
}
