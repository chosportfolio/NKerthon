import { validAssessment, type Resolution } from './cohortUpdates.ts'
import { archiveBoards, departmentPages, schoolBoards } from './schoolSources.ts'

export type ChangeRow = [string,number,string,string,string,string]
export type Workbook = {url:string; date:string; rows:ChangeRow[]}
export type Pair = {kind:'rename'|'substitute'; previous:string; oldName:string; next:string; newName:string}
export type CreditChange = {kind:'credits'; required:number; elective:number; liberal:number; total:number}
type Assessment = Extract<Resolution,{kind:'assessment'}>
type Value = Pair | Assessment | CreditChange | {kind:'review'}
export type AcademicRule = {year:number; department:string; value:Value}
export type AcademicSource = {url:string; date:string; digest:string; review:boolean; rules:AcademicRule[]}
export type AcademicData = {
  workbook?:Workbook
  sources:AcademicSource[]
  medicine:number
  coverage:Record<string,number>
}

const schoolUrls=[...schoolBoards,...archiveBoards].map(({host,menu,site,seq})=>
  'https://'+host+'.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID='+menu+'&SITE_NO='+site+'&BOARD_SEQ='+seq+'&BBS_SEQ=')
export const medicalList='https://medicine.kku.ac.kr/PostList.do?boardSeq=26&menuSeq=72'
export const medicalPost='https://medicine.kku.ac.kr/PostView.do?boardSeq=26&menuSeq=72&seq='
export const csPage='https://cs.kku.ac.kr/cms/FR_CON/index.do?MENU_ID=100'
const numeric=(s:string)=>/^[1-9]\d{0,11}$/.test(s)
export const registry=(s:string)=>/^https:\/\/rule\.konkuk\.ac\.kr\/lmxsrv\/law\/lawFullContent\.do\?SEQ=(193|409|410|411|414)&SEQ_HISTORY=[1-9]\d{0,8}$/.test(s)
const trusted=(s:string)=>s===csPage || registry(s) || departmentPages.some(p=>p.url===s) ||
  [...schoolUrls,medicalPost].some(prefix=>s.startsWith(prefix) && numeric(s.slice(prefix.length)))
const safeName=(s:string)=>typeof s==='string' && s.length>0 && s.length<=100 && !/[<>\n\r@]|https?:|01\d[- ]?\d{3,4}[- ]?\d{4}/i.test(s)
const validDate=(date:string)=>/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
const code=(s:string)=>typeof s==='string' && /^[A-Z]{4}\d{5}$/.test(s)
const validYear=(n:number)=>Number.isInteger(n) && n>=2017 && n<=2099
const keys=(o:object,n:number)=>Object.keys(o).length===n
export function validWorkbook(w: Workbook) {
  return keys(w,3) && validDate(w.date) && w.url.startsWith(schoolUrls[1]) && trusted(w.url) &&
    Array.isArray(w.rows) && w.rows.length>=634 && w.rows.length<=3000 &&
    w.rows.every(row=>Array.isArray(row) && row.length===6 && safeName(row[0]) && (row[1]===0 || validYear(row[1])) &&
      code(row[2]) && safeName(row[3]) && code(row[4]) && safeName(row[5])) &&
    new Set(w.rows.map(r=>JSON.stringify([r[0],r[1],r[2],r[4]]))).size===w.rows.length
}

export function validAcademicValue(v:Value) {
  if (v.kind==='review') return keys(v,1)
  if (v.kind==='credits') return keys(v,5) && [v.required,v.elective,v.liberal,v.total].every(n=>Number.isInteger(n)&&n>=0) &&
    v.total>=90 && v.total<=300 && v.liberal>=10 && v.required+v.elective>=20 && v.required+v.elective+v.liberal<=v.total
  if (v.kind==='assessment') return validAssessment(v)
  return (v.kind==='rename' || v.kind==='substitute') && keys(v,5) && code(v.previous) && code(v.next) &&
    safeName(v.oldName) && safeName(v.newName) && (v.previous!==v.next || (v.kind==='rename' && v.oldName!==v.newName))
}

export function validAcademicData(data: AcademicData, rows:{department:string;year:number}[]) {
  try {
    if (!keys(data,data.workbook ? 4 : 3) || (data.workbook && !validWorkbook(data.workbook)) ||
        !Number.isSafeInteger(data.medicine) || data.medicine<3729 || data.medicine>=1e9 ||
        !Array.isArray(data.sources) || data.sources.length>2500 ||
        new Set(data.sources.map(s=>s.url)).size!==data.sources.length) return false
    const allowed = new Set(rows.map(r=>r.year+' '+r.department))
    const coverage:Record<string,number>={}
    for (const r of rows) coverage[r.year]=(coverage[r.year]??0)+1
    return keys(data.coverage,Object.keys(coverage).length) && Object.entries(coverage).every(([y,n])=>data.coverage[y]===n) &&
      data.sources.every(s=>keys(s,5) && trusted(s.url) && validDate(s.date) &&
        /^[a-f0-9]{64}$/.test(s.digest) && typeof s.review==='boolean' &&
        Array.isArray(s.rules) && s.rules.length<=2000 && s.rules.every(r=>keys(r,3) && validYear(r.year) &&
          safeName(r.department) && allowed.has(r.year+' '+r.department) && validAcademicValue(r.value) && (r.value.kind!=='credits' ||
            (r.year!==2017 || r.department!=='간호학과'))))
  } catch { return false }
}

type Verified<T> = {url:string; value:T}
export function academicFor(data:AcademicData|undefined,department:string,year:number) {
  const all = data?.sources.flatMap(s=>s.rules.filter(r=>r.department===department && r.year===year)
    .map(r=>({url:s.url,value:r.value}))) ?? []
  const review = new Set(all.filter(r=>r.value.kind==='review').map(r=>r.url))
  const pairs: Verified<Pair>[]=[]
  const groups = new Map<string,typeof all>()
  for (const r of all) {
    const v=r.value
    if (v.kind==='review') continue
    const key='previous' in v ? 'course:'+v.previous : v.kind
    const list=groups.get(key)??[]
    list.push(r)
    groups.set(key,list)
  }
  let credits:Verified<CreditChange>|undefined, assessment:Verified<Assessment>|undefined
  for (const list of groups.values()) {
    if (new Set(list.map(r=>JSON.stringify(r.value))).size>1) {
      for (const r of list) review.add(r.url)
      continue
    }
    const {value,url}=list[0]
    if (value.kind==='credits') credits={value,url}
    else if (value.kind==='assessment') assessment={value,url}
    else if ('previous' in value) pairs.push({value,url})
  }
  return {credits,assessment,pairs,review:[...review]}
}
