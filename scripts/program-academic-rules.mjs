import { assessment, compact, exclude } from './program-cohort-rules.mjs'
import { validAcademicValue } from '../src/features/schedule/data/academicUpdates.ts'
import { watchTargets } from '../src/features/schedule/data/cohortUpdates.ts'

const norm = name=>compact(name).replace(/[·‧ㆍ]/g,'').toUpperCase()
const yearToken=/(?<!\d)(?:20)?(\d\d)(?:학번|(?:학년도|년)(?:이후|부터)?(?:신)?입학(?:생|자)|학년도신입생)(이후|부터|이전|까지)?/g
const range=/(?<!\d)(?:20)?(\d\d)(?:학번|학년도)?[~∼-](?:20)?(\d\d)(?:학번|학년도입학(?:생|자))/
const pending=/아님|아니|특례|적용하지|예외|한시|학번별예시|기준안|변경안|부칙에따라|시행전|유예|수정예정|변경전기준|검토|기존안|미정|개정안|시행예정|예고|예시|의견수렴|신청기간|경우에만|미적용|면제|대체불가|인정불가|인정하지|대체하지|불인정|불허|미인정|취소|소급|폐지예정|다전공|부전공|편입|재입학|복수전공|휴학|제외|문의사항|개정\(안\)|대상자에한|20\d\d[년.-]\d+[월.-]/
const clean=s=>s.replace(/^[\s·:※★*[\]【】]+|[\s,;:。.*·[\]【】]+$/g,'').trim()
const task=/졸업|명칭변경|과목명변경|대체|전공필수|동일교과목|전필|개명|이수학점/
export const isCandidate=s=>/졸업(?:요건|조건|심사|인증|시험|논문|작품|학점|기준|자격|이수)|학칙|시행세칙|시행요강|명칭변경|과목명|대체(?:이수|인정|신청|수강|가능|교과목|과목)|교과목대체|과목변경|동일교과목|교과목개편|교육과정(?:변경|개편|개정)|전필|전공필수|이수(?:학점|기준|요건)|전공이수|과목대체|폐지교과목/.test(compact(s))

function yearsFor(text) {
  const inclusive=text.match(range)
  if (inclusive) {
    if (yearToken.test(text.replace(range,''))) {yearToken.lastIndex=0;return}
    const from=2000 + +inclusive[1], to=2000 + +inclusive[2]
    if (from<=to && !/부터|이전|이후|까지/.test(text)) return y=>from<=y && y<=to
    return
  }
  const scopes=[...text.matchAll(yearToken)]
  if (!scopes.length || new Set(scopes.map(m=>m[1])).size!==1 || /[~∼]|(?<!\d)\d{2,4}[-,·]\d{2,4}학번/.test(text)) return
  const year=2000 + +scopes[0][1]
  const op=scopes[0][2] ?? (/(?:학년도|년)(?:이후|부터)입학/.test(scopes[0][0])?'부터':'')
  if (/이후|부터/.test(op)) return y=>y>=year
  if (/까지/.test(op)) return y=>y<=year
  if (op) return
  return y=>y===year
}

function splitCredits(text) {
  const fields={전필:'required',전공필수:'required',전선:'elective',전공선택:'elective',교양:'liberal',총:'total',합계:'total',졸업:'total'}
  const label=/(전공필수|전필|전공선택|전선|교양|총|졸업|합계)(?:최저|최소)?(?:이수)?(?:학점)?[:：]?(\d{1,3})학점/g
  const v={kind:'credits'}
  for (const [,k,n] of text.matchAll(label)) {
    if (Object.hasOwn(v,fields[k])) return
    v[fields[k]]=+n
  }
  if (!/졸업/.test(text) || /전공기초|실습|포함|필요없|초과|이하|미만|(?:전공|교양)선택군|다만|최대|특례|경우|아님|이수구분|별도|선택과목|미충족|아니|않|제한|휴학생|기존|면제|가산|이전|변경전|변경후|[+&]|\d+학점/.test(text.replace(label,''))) return
  if (validAcademicValue(v)) return v
}

function coursePair(raw) {
  const text=compact(raw)
  const rename=/명칭변경|과목명변경|동일교과목/.test(text)
  const replacement=/전필대체|전공필수대체|대체(?:이수|신청|인정|교과목|과목)/.test(text)
  if (rename===replacement || /단,|경우|추가|대신|예외|에한|[+&]|아님|불가|한시|학기|취소|인정안|초과|제한|이전|소급|유예|택\d|않|폐지안/.test(text)) return
  const matches=[...raw.matchAll(/([가-힣a-zA-Z0-9·&+ ]{1,80}?)\s*[(（]([A-Z]{4}\d{5})[)）]/g)]
  if (matches.length!==2 || (text.match(/[A-Z]{4}\d{5}/g)??[]).length!==2) return
  const [first,last]=matches
  if (!/^(?:→|=>|->)$/.test(compact(raw.slice(first.index+first[0].length,last.index)))) return
  if (clean(raw.slice(last.index+last[0].length)).length) return
  const oldName=clean(first[1].split(/학번(?:부터|이후|까지)?|입학생|입학자|교과목명칭변경|명칭변경|과목명변경|전필대체|전공필수대체|대체과목|대체교과목|변경 전/).at(-1))
  const newName=clean(last[1])
  if (/학번|학년도|학과|교과목|대체|명칭변경/.test(oldName+newName)) return
  return {kind:rename?'rename':'substitute',previous:first[2],oldName,next:last[2],newName}
}

export function parsePolicy({title='',body='',department='',rows}) {
  const raw=(title+'\n'+body).normalize('NFKC').trim()
  const text=compact(raw)
  if (!text || !task.test(text) || text.length>1300 || pending.test(text)) return []
  const inScope=yearsFor(text)
  if (!inScope) return []
  const names=[...new Set(rows.map(r=>r.department))]
  const label=norm(text)
  const named=names.filter(d=>label.includes(norm(d))).filter(d=>
    !names.some(n=>n!==d && norm(n).length>norm(d).length && norm(n).includes(norm(d)) && label.includes(norm(n))))
  if (named.length>1 || (named.length && department && named[0]!==department)) return []
  const owner=named[0] ?? department
  if (!names.includes(owner) || !named.length && /[가-힣]+(?:학과|전공)(?:생|학번|입학|졸업|공지|대상)/.test(text)) return []
  const scope=rows.filter(r=>r.department===owner && inScope(r.year))
  if (!scope.length) return []
  if (/[~∼]/.test(text.replace(range,''))) return []
  const stripped=text.replaceAll(compact(owner),'').replace(range,scope[0].year+'학번')
  let v=coursePair(raw)
  if (!v && !/[A-Z]{4}\d{5}/.test(text)) {
    v=splitCredits(stripped)
    if (!v && !exclude.test(stripped) && !/졸업논문\(시험\)/.test(stripped)) v=assessment(stripped)
  }
  if (!v || !validAcademicValue(v)) return []
  return scope.flatMap(({year,department})=>{
    // 다섯 건의 세부 기준은 전용 검증기에서 시행일과 대조한다.
    if (watchTargets.some(t=>t.year===year && t.department===department &&
      (t.year===2017 ? v.kind==='credits' : v.kind==='assessment'))) return []
    return [{year,department,value:v}]
  })
}

// 한 게시물의 여러 교과목은 동일한 적용 범위와 각 행의 방향이 모두 명확할 때만 처리한다.
export function parseAnnouncement(input) {
  const {title,body}=input
  const lines=body.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
  if (lines.length<2 || lines.length>120 || !yearsFor(compact(title)) ||
      pending.test(compact(title+body))) return parsePolicy(input)
  const header=compact(lines[0])
  const courseHeader=/^(?:변경전|기존|원과목|폐지교과목)학수번호(?:교)?과목명(?:변경후|신규|대체과목|대체교과목)학수번호(?:교)?과목명$/.test(header)
  if (courseHeader) lines.shift()
  if (/^교양(?:전공필수|전필)(?:전공선택|전선)(?:합계|졸업학점|총학점)$/.test(header) && lines.length===2) {
    const cells=lines[1].split(/\s+/)
    if (cells.length!==4 || !cells.every(s=>/^\d{1,3}(?:학점)?$/.test(s))) return []
    return parsePolicy({...input,body:cells.map((v,i)=>['교양','전필','전선','총'][i]+parseInt(v,10)+'학점').join(' ')})
  }
  if (!/대체|명칭변경|과목명변경/.test(compact(title))) return parsePolicy(input)
  const results=[]
  for(const line of lines) {
    if (yearsFor(compact(line))) return []
    let body=line
    if (courseHeader) {
      const cols=line.match(/^([A-Z]{4}\d{5})\s+(.+?)\s+([A-Z]{4}\d{5})\s+(.+)$/)
      if (!cols) return []
      body=cols[2]+'('+cols[1]+') → '+cols[4]+'('+cols[3]+')'
    }
    const match=parsePolicy({...input,body})
    if (!match.length || match.some(r=>!('previous' in r.value))) return []
    results.push(...match)
  }
  return results
}
