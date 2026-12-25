import { graduationRequirementData as defaults, handbookSources as originals } from './graduationRequirementData.ts'
import { validAcademicData, type AcademicData } from './academicUpdates.ts'
import { validCohortWatch, watchTargets, type CohortWatch, type WatchEntry } from './cohortUpdates.ts'
import type { RequiredMajorCourse } from '../services/requiredMajorCourses.ts'
import type { GraduationRequirement } from '../constants/graduationRequirements.ts'
import type { AdditionalMajorCategory } from '../constants/academicTerms.ts'

export type ProgramRole = 'major' | AdditionalMajorCategory
type Link = { title: string; url: string }
export type ProgramNotice = Link & {
  department: string
  date: string
  role: ProgramRole
  topic: 'credits' | 'primary' | 'exam' | 'thesis' | 'project' | 'conversion' | 'review'
  summary: string
  from?: number
  through?: number
  credits?: number
  includeRequired?: boolean
  subjects?: string[]
  mandatory?: { required: number; elective: number }
  exempt?: boolean
}
export type SelectionNotice = Link & {
  year: number; semester: 1 | 2; inbound: string[]; outbound: string[]; sameField: boolean
}
export type CreditRow = Omit<GraduationRequirement, 'liberalBasic' | 'liberalAdvanced' | 'liberalCulture'>
export type ProgramBook = {
  year: number
  source: typeof originals[number]
  rows: CreditRow[]
  courses: Record<string, RequiredMajorCourse[]>
}
export type WeeklyReview = {
  checkedAt:number; boardPages:number; departmentPages:number; archivePosts:number
  scanned:number; agreed:number; held:number; applied:number
  reviewUrls?:string[]
}
export type ProgramFeed = {
  weekly?: WeeklyReview
  version: 1
  checkedAt: number
  books: ProgramBook[]
  notices: ProgramNotice[]
  selections: SelectionNotice[]
  problems: string[]
  cohorts?: CohortWatch
  academic?: AcademicData
}

const text = (value: unknown, limit: number) => typeof value === 'string' && value.length > 0 && value.length <= limit
const number = (n: number, max = 500) => Number.isInteger(n) && n >= 0 && n <= max
const year = (n: number) => number(n, 2099) && n >= 2017
const array = (items: unknown, max: number) => Array.isArray(items) && items.length <= max
const code = (id: string) => /^[A-Z]{4}\d{5}$/.test(id)

function official(url: string, menu?: string) {
  const u = new URL(url)
  return /^[a-z0-9-]+\.kku\.ac\.kr$/.test(u.hostname) && u.protocol === 'https:' &&
    !u.username && !u.password && !u.port && u.pathname === '/cms/FR_CON/BoardView.do' &&
    (!menu || (u.hostname === 'www.kku.ac.kr' && u.searchParams.get('MENU_ID') === menu)) &&
    ['BOARD_SEQ','SITE_NO','MENU_ID','BBS_SEQ'].every(k => /^\d{1,12}$/.test(u.searchParams.get(k) ?? ''))
}

export function validBook({year: y, source, rows, courses}: ProgramBook) {
  if (!year(y) || y < 2025 || !official(source.url,'590') || !source.primary ||
    ![source.page, source.majorCoursesPage, source.sameCoursePage, source.primary.multiplePage, source.primary.minorPage]
      .every(p => p && number(p, 2000)) ||
    ![source.primary.credits,source.primary.educationCredits].every(n => number(n,120) && n >= 10) ||
    !array(rows, 120) || rows.length < 25 || new Set(rows.map(r => r.department)).size !== rows.length) return false
  const known = defaults.filter(r => r.year === y)
  if (known.some(d => !rows.some(r => r.department === d.department))) return false
  return rows.every(r => {
    if (r.year !== y || !text(r.department, 60) || !/(과|전공)$/.test(r.department) ||
      ![r.liberal,r.majorRequired,r.majorElective,r.majorTotal,r.graduation].every(v => number(v,300)) ||
      r.majorRequired + r.majorElective !== r.majorTotal || r.graduation < 90 || !r.liberal || !r.majorTotal ||
      r.majorTotal + r.liberal > r.graduation || ![r.multiple,r.minor].every(n => n === null || (number(n,r.majorTotal) && n >= 9))) return false
    const list = courses[r.department] ?? []
    return array(list, 180) && new Set(list.map(c => c.id)).size === list.length &&
      list.every(c => code(c.id) && text(c.name, 100) && c.credits && number(c.credits, 12) && c.handbookPage &&
        number(c.handbookPage,2000) && number(c.gradeYear,6) && !c.choice && !c.reviewNote && array(c.offeredTerms,0)) &&
      list.reduce((sum,c) => sum + (c.credits ?? 0), 0) === r.majorRequired
  })
}

function validCreditNotice(item: ProgramNotice, books: ProgramBook[]) {
  if (item.credits === undefined) return true
  if (item.topic !== 'credits' || !number(item.credits,120) || item.credits < 9) return false
  const rows = books.find(book => book.year === item.from)?.rows ?? defaults
  const rule = rows.find(r => r.year === item.from && r.department === item.department)
  return !rule || item.credits <= rule.majorTotal
}

export function allProgramRows(books:ProgramBook[]) {
  const years = new Set(books.map(b=>b.year))
  return [...defaults.filter(row=>!years.has(row.year)),...books.flatMap(b=>b.rows)]
}

function validWeekly(w:WeeklyReview,checkedAt:number,academic:AcademicData) {
  if (w.reviewUrls!==undefined) {
    if (!array(w.reviewUrls,2500) || new Set(w.reviewUrls).size!==w.reviewUrls.length) return false
    const published=new Set(academic.sources.map(s=>s.url))
    if (!w.reviewUrls.every(url=>published.has(url))) return false
  }
  return Object.keys(w).length===(w.reviewUrls===undefined?8:9) && Number.isSafeInteger(w.checkedAt) && w.checkedAt>0 && w.checkedAt<=checkedAt &&
    [w.boardPages,w.departmentPages,w.archivePosts,w.scanned,w.agreed,w.held,w.applied].every(n=>number(n,100000)) &&
    w.boardPages>0 && w.departmentPages>0 && w.agreed+w.held===w.scanned
}

// 같은 검증을 수집 단계, 서버 저장 전, 브라우저 적용 전에 각각 수행한다.
export function validProgramFeed(value: unknown): value is ProgramFeed {
  const data = value as ProgramFeed
  try {
    return data.version === 1 && Number.isSafeInteger(data.checkedAt) && data.checkedAt > 0 &&
      data.checkedAt <= Date.now() + 300000 && array(data.books, 30) && data.books.every(validBook) &&
      new Set(data.books.map(book => book.year)).size === data.books.length &&
      array(data.problems, 100) && data.problems.every(item => text(item,120)) &&
      (data.cohorts === undefined || validCohortWatch(data.cohorts)) &&
      (data.academic === undefined || validAcademicData(data.academic,allProgramRows(data.books))) &&
      (data.weekly === undefined || (!!data.academic && validWeekly(data.weekly,data.checkedAt,data.academic))) &&
      array(data.selections, 100) && new Set(data.selections.map(s=>s.year+'-'+s.semester)).size === data.selections.length &&
      data.selections.every(item => year(item.year) && [1,2].includes(item.semester) &&
        official(item.url,'1740') && text(item.title,250) && typeof item.sameField === 'boolean' &&
        [item.inbound,item.outbound].every(list => array(list,100) && list.every(name => text(name,60)))) &&
      array(data.notices, 1500) && data.notices.every(n => official(n.url) && text(n.title,250) &&
        text(n.department,60) && text(n.summary,450) && /^\d{4}-\d\d-\d\d$/.test(n.date) &&
        ['major','multiple','minor'].includes(n.role) &&
        ['credits','primary','exam','thesis','project','conversion','review'].includes(n.topic) &&
        (n.from === undefined || year(n.from)) && (n.through === undefined || (!!n.from && year(n.through) && n.through >= n.from)) &&
        (n.exempt === undefined || typeof n.exempt === 'boolean') &&
        validCreditNotice(n,data.books) &&
        (n.includeRequired === undefined || (typeof n.includeRequired === 'boolean' && n.topic === 'credits')) &&
        (!n.subjects || (array(n.subjects,40) && n.subjects.length && n.subjects.every(code) && n.topic === 'credits')) &&
        (!n.mandatory || (n.topic === 'primary' && n.role === 'major' && number(n.mandatory.required,100) &&
          number(n.mandatory.elective,100) && n.mandatory.required + n.mandatory.elective >= 20)) &&
        (n.topic !== 'credits' || (n.role !== 'major' && !!n.from)) && (n.topic !== 'primary' || (!!n.mandatory && !!n.from)))
  } catch { return false }
}

export let programFeed: ProgramFeed | null = null

export function cohortUpdate({year,department}: {year:number; department:string}, feed=programFeed): WatchEntry | undefined {
  const matches = (c:{year:number; department:string}) => c.year === year && c.department === department
  return feed?.cohorts?.entries.find(matches) ??
    (watchTargets.some(matches) ? {year,department,status:'pending'} : undefined)
}
export let graduationRequirementData: readonly CreditRow[] = defaults
export let handbookSources = originals
export let admissionYears = Object.keys(originals).map(Number).sort()
const listeners = new Set<() => void>()
export const getProgramFeed = () => programFeed
export function subscribePrograms(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function applyProgramFeed(next: ProgramFeed) {
  if (!validProgramFeed(next) || (programFeed && programFeed.checkedAt >= next.checkedAt) ||
      (programFeed?.cohorts && !next.cohorts) || (programFeed?.academic && !next.academic)) return false
  graduationRequirementData = allProgramRows(next.books)
  handbookSources = { ...originals, ...Object.fromEntries(next.books.map(book => [book.year,book.source])) }
  admissionYears = Object.keys(handbookSources).map(Number).sort()
  programFeed = next
  for (const listener of listeners) listener()
  return true
}

export function noticesFor(department: string, year: number, role: ProgramRole) {
  const found = new Map<string,ProgramNotice>()
  for (const item of programFeed?.notices ?? []) {
    if (item.department !== department || item.role !== role || (item.from && year < item.from) || (item.through && year > item.through)) continue
    const old = found.get(item.topic)
    if (!old || item.date > old.date || (item.date === old.date && Number(new URL(item.url).searchParams.get('BBS_SEQ')) >
      Number(new URL(old.url).searchParams.get('BBS_SEQ')))) found.set(item.topic,item)
  }
  return [...found.values()]
}
