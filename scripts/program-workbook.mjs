import { spawnSync } from 'node:child_process'
import { compact } from './program-cohort-rules.mjs'

export function readWorkbook(bytes) {
  const out = spawnSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-X','utf8','scripts/read-program-xlsx.py'],{input:bytes,encoding:'utf8',timeout:30000,windowsHide:true,maxBuffer:4000000})
  if (out.status !== 0) throw Error('명칭변경 엑셀 판독 실패')
  return JSON.parse(out.stdout)
}

const clean = s => (s ?? '').trim().replace(/\s+/g,' ')
const code = s => /^[A-Z]{4}\d{5}$/.test(s)
const pair = row => row.flatMap((s,i)=>compact(s)==='학수번호' && /^(?:교)?과목명$/.test(compact(row[i+1]??'')) ? [i] : [])

// 시트 연도는 과목 개편 연도다. 입학연도 제한으로 사용하지 않는다.
export function workbookRows(sheets) {
  const rows=[]
  for (const {name,rows:matrix} of sheets) {
    const extra=name==='별도'
    if (!extra && !/^20\d\d(?:학년도)?$/.test(name)) throw Error('명칭변경 시트 확인 필요')
    const year=extra ? 0 : +name.slice(0,4)
    let head=matrix.findIndex(r=>pair(r).length===2)
    if (head<0 || head>10) throw Error('명칭변경 열 확인 필요')
    const [a,b]=pair(matrix[head])
    const headers=matrix.slice(0,head+1)
    const department=headers.flatMap(r=>r.map((s,i)=>[compact(s),i])).find(([s,i])=>
      /^(?:대학\/학과|학과명|학과|개설학과|학과\(전공\))$/.test(s) && i<a)?.[1]
    const header=compact(headers.flat().join(''))
    if (department==null || !extra && !header.includes(String(year-1)) ||
       !extra && !header.includes(String(year))) throw Error('명칭변경 소속 또는 연도 확인 필요')
    if (!extra && !headers.some(r=>r.some((s,i)=>i<=a && compact(s).includes(String(year-1))) &&
        r.some((s,i)=>i>a && i<=b && compact(s).includes(String(year))))) throw Error('변경 전후 방향 확인 필요')
    for (const row of matrix.slice(head+1)) {
      const prev=compact(row[a]??''), next=compact(row[b]??'')
      if (!prev && !next || pair(row).length===2) continue
      // 2020 시트 53·54행의 변경 후 학수번호와 과목명은 한 셀로 병합되어 있다.
      const last=rows.at(-1)
      if (year===2020 && prev==='BKSA58102' && !next && last?.[2]==='BKSA58101' &&
          last[4]==='BZZA62440' && clean(row[a+1])==='성신의대학생활지도2') {
        rows.push([last[0],year,prev,clean(row[a+1]),last[4],last[5]])
        continue
      }
      const dept=clean(row[department]), before=clean(row[a+1]), after=clean(row[b+1])
      if (!code(prev) || !code(next) || !dept || !before || !after || [dept,before,after].includes('?')) {
        throw Error('명칭변경 행 확인 필요 '+name+' '+(code(prev)?prev:''))
      }
      rows.push([dept,year,prev,before,next,after])
    }
  }
  return rows
}
