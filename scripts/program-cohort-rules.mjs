import { validResolution, watchedMajors } from '../src/features/schedule/data/cohortUpdates.ts'

export const compact = text => text.normalize('NFKC').replace(/\s+/g,'')
const exams = ['졸업논문','졸업시험','졸업작품']
const languages = ['TOEIC','iBT','IELTS','TEPS','JPT','HSK']
const scopeYear = /(?<!\d)(?:20)?(\d\d)(?:학번|학년도?(?:이후|부터)?(?:신)?입학(?:생|자)|학년도신입생|년입학(?:생|자))/g
export const exclude = /예고|의견수렴|개정\s*\(안\)|개정안|예시|검토|폐지|취소|변경전|예정|한시|미확정|다전공|부전공|복수전공|편입|제외|예외|이전|이하|이내|학번까지|학년도까지|재입학|대학원|면제|불인정|불가|미적용|적용하지|필수아님|필수가아|아니|대신|장학|특례|자격증|중단|유예|신청기간|모의|별도|유효기간|유효한|까지제출|추가로|[~∼]/

// 부분 문자열(사회복지상담심리전공) 또는 비슷한 옛 학과명은 자동 승계하지 않는다.
function currentMajors(text) {
  const names = text.replaceAll('사회복지상담심리전공','').replaceAll('사회복지상당심리전공','')
  return watchedMajors.filter(d => names.includes(d))
}

export function assessment(text) {
  // 접수 및 시험 일정만 알리는 글은 요건이 아니다.
  if (!/졸업(?:요건|조건|기준|심사|인증)|필수|해야|택1|택일/.test(text)) return
  if (/및|그리고|동시|모두|전부|[+&]|초과|미만/.test(text)) return
  const options = exams.filter(name => text.includes(name))
  const scores = {}
  const score = /(?:TOEFL\(?iBT\)?|iBT|TOEIC|IELTS|TEPS|JPT|HSK)[:：]?\d{1,3}(?:\.5)?(?!\d)(?:점|급)?(?:이상)?/gi
  let duplicate = false
  let rest = text.replace(score, match => {
    const lang = languages.find(l => match.toLowerCase().includes(l.toLowerCase()))
    if (Object.hasOwn(scores,lang)) duplicate = true
    scores[lang] = Number(match.match(/\d+(?:\.5)?/)[0])
    return '#'
  })
  if (duplicate || (!Object.keys(scores).length && /어학|외국어|토익|TOEIC|TOEFL/.test(text))) return
  if (options.length + Number(Object.keys(scores).length > 0) > 1 &&
    (!/택1|택일|중하나|중한가지|또는|혹은/.test(text) || /모두|및|그리고|동시|필수/.test(text))) return
  if (/\d+학점|이상취득후|이수후|가산점|중2|택2|추가요건|이외|제한|다만|경우|조건부|단,|[+&]/.test(rest)) return
  // 알려진 단일/선택 문장만 허용한다. 잔여 단어나 숫자는 추가 조건일 수 있다.
  rest = rest.replaceAll('졸업논문(시험)관련시행요강','').replaceAll('졸업논문(시험)','')
    .replace(scopeYear,'').replace(/평생교육학부|첨단산업융합학과|라이프설계융합학과|KU글로컬혁신대학/g,'')
  for (const name of [...watchedMajors,...exams]) rest = rest.replaceAll(name,'')
  rest = rest.replace(/졸업(?:요건|조건|기준|인증|심사|대체)|학점외|공인(?:외국어|어학)(?:시험)?(?:성적)?|외국어시험|어학성적|점수|기준|공지사항|최종|확정|변경|개정|안내|이상|신설|이후|부터|해당|대상|적용|필수|통과|합격|충족|취득|인정|제출|선택|택일|택1|하나|한가지|중|또는|혹은|합니다|됩니다|입니다|해야|으로|한다|[은는을를에만이의가#.,:·/()【】\[\]。-]/g,'')
  if (rest) return
  return {kind:'assessment',options,scores}
}

function credits(text) {
  if (/다만|경우|초과|선택군|학점인정제|택[12]|포함|실습|[+]|미만|이수하지|감면/.test(text)) return
  const values = {}
  const key = {교양:'liberal',전공기초:'foundation',전공필수:'required',전필:'required',
    전공선택:'elective',전선:'elective',총:'total',합계:'total',졸업:'total'}
  const labels = /(전공기초|전공필수|전필|전공선택|전선|교양|졸업|총|합계)(?:최저|최소)?(?:이수)?(?:학점)?[:：]?(\d{1,3})학점/g
  for (const m of text.matchAll(labels)) {
    const k = key[m[1]]
    if (Object.hasOwn(values,k)) return
    values[k] = +m[2]
  }
  const {required,elective,liberal,foundation=0,total} = values
  if (total !== 135 || !required || !liberal || elective===undefined ||
      /\d+학점/.test(text.replace(labels,'')) || /전공기초/.test(text) && !foundation) return
  return {kind:'credits',required:required+foundation,elective,liberal,foundation,total}
}

// 간호학과 졸업이수학점은 한 문장에 여러 입학연도를 묶어 명시하기도 한다.
// 범위가 완전하고 양끝이 입학연도일 때만 대상 학번으로 좁힌다.
function nursingScope(text) {
  return text.replace(/(?<!\d)(20\d\d)(?:학년도)?[~∼-](20\d\d)학년도입학(?:생|자)/g,
    (s,from,to) => +from<=2017 && +to>=2017 && +to<=2099 ? '2017학년도입학생' : s)
}

// undefined는 다른 학번, 'review'는 같은 학번이나 정형화할 수 없는 자료다.
export function classifyText(target,raw) {
  const normalized = compact(raw).replaceAll('토익','TOEIC').replace(/ai빅데이터/gi,'AI빅데이터')
  const nursing = target.year === 2017
  const text = nursing ? nursingScope(normalized) : normalized
  if (nursing ? !text.includes('간호학과') : !currentMajors(text).includes(target.department)) return
  const years = [...text.matchAll(scopeYear)].map(m=>2000+Number(m[1]))
  if (!years.includes(target.year)) return
  if (!/졸업|전필|전공필수/.test(text)) return
  if (text.length>750 || /졸업논문\(시험\)/.test(text) || exclude.test(text) || new Set(years).size!==1 ||
      /20\d\d년\d+월|20\d\d[.-]\d|학년도\d학기|부터시행|소급하지|대상이아|아님|않|제출시|미충족/.test(text) ||
      (!nursing && currentMajors(text).length!==1)) return 'review'
  const result = nursing ? credits(text) : assessment(text)
  return result && validResolution(target,result) ? result : 'review'
}

export function parseAppendix({body,cells}) {
  // HWP 셀 주소·상위 학과·머리글까지 검증한다. 열 이동/각주/기타 조건을 추측하지 않는다.
  const heading = ['졸업논문','졸업시험','졸업작품','실습실기','TOEIC','TOEFL(iBT)','IELTS','TEPS','JPT','HSK','기타','기타']
  if (!/별표2.*GLOCAL.*졸업요건/.test(compact(body.slice(0,180))) ||
      heading.some((label,i) => !cells.some(([col,row,,,v]) =>
        col===i+4 && row===(i>=4 && i<11 ? 1 : 0) && compact(v)===label))) throw Error('별표 2 표제 또는 열 구성 변경')
  const found = new Map()
  for (const name of watchedMajors) {
    const matches = cells.filter(([col,,,,v])=>col===3 && compact(v)===name)
    if (!matches.length) continue
    found.set(name,'review')
    const school = name==='상담심리전공' ? '라이프설계융합학과' : '첨단산업융합학과'
    const [,row] = matches[0]
    if (matches.length!==1 || !cells.some(([c,r,w,h,t])=>c===1 && w===2 && r<=row && row<r+h && compact(t)===school)) continue
    const rowCells = cells.filter(([c,r,w,h])=>r===row && c>=4 && c<=15 && w===1 && h===1)
    const values = Array.from({length:12},(_,i)=>compact(rowCells.find(([c])=>c===i+4)?.[4] ?? '?'))
    if (rowCells.length!==12 || values.slice(0,3).some(v=>!['O','X'].includes(v)) ||
        values[3]!=='X' || values.slice(10).some(v=>v && v!=='-')) continue
    const marks=values.slice(4,10)
    if (marks.some((m,i)=>!/^(-|\d{1,3}(\.5)?)$/.test(i===5 ? m.replace(/급$/,'') : m))) continue
    const result={kind:'assessment',options:exams.filter((_,i)=>values[i]==='O'),
      scores:Object.fromEntries(marks.flatMap((v,i)=>v==='-' ? [] : [[languages[i],Number(v.replace(/급$/,''))]]))}
    if (validResolution({department:name,year:2026},result)) found.set(name,result)
  }
  return found
}
