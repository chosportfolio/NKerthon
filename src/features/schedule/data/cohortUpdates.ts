// 자동 확정 범위는 이 다섯 조합의 미확인 항목으로 한정한다.
// 원문은 보내지 않는다. 서버·앱·수집기가 같은 출처와 값 검사를 수행한다.
import { departmentPages } from './schoolSources.ts'

export const watchedMajors = ['배터리반도체융합산업전공','AI빅데이터전공','스마트푸드테크산업전공','상담심리전공']
export const watchTargets = [
  ...watchedMajors.map(department => ({ department, year:2026 })),
  { department:'간호학과', year:2017 },
]
export const initialRevisions = {193:3836,409:3802,410:3803,411:3546}
export const nursingPage = 'https://nursing.kku.ac.kr/cms/FR_CON/index.do?MENU_ID=110'
export const rulePage = (seq:number, revision:number) =>
  'https://rule.konkuk.ac.kr/lmxsrv/law/lawFullContent.do?SEQ=' + seq + '&SEQ_HISTORY=' + revision

const ranges = {TOEIC:[10,990],iBT:[1,120],IELTS:[1,9],TEPS:[1,600],JPT:[10,990],HSK:[1,6]}
type Language = keyof typeof ranges
export type ExamOption = '졸업논문' | '졸업시험' | '졸업작품'
type Scope = {department:string; year:number}
export type Resolution = {
  kind:'credits'; required:number; elective:number; liberal:number; foundation:number; total:number
} | {
  kind:'assessment'; options: ExamOption[]; scores: Partial<Record<Language,number>>
}
export type WatchEntry = Scope & (
  { status:'pending' } | { status:'review'; url:string } |
  { status:'applied'; url:string; result:Resolution }
)
export type CohortWatch = {
  revisions: typeof initialRevisions
  entries: WatchEntry[]
}

function allowedSource(entry: Scope, url:string) {
  const nursing = entry.year === 2017
  if (nursing && url === nursingPage) return true
  if (departmentPages.some(p=>p.url===url && p.department===entry.department)) return true
  const law = /^https:\/\/rule\.konkuk\.ac\.kr\/lmxsrv\/law\/lawFullContent\.do\?SEQ=(193|409|410|411)&SEQ_HISTORY=([1-9]\d{0,8})$/.exec(url)
  if (law) {
    const seq = Number(law[1]) as keyof typeof initialRevisions
    return (nursing ? seq !== 193 : seq === 193) && +law[2] >= initialRevisions[seq]
  }
  const prefix = nursing
    ? 'https://nursing.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=330&SITE_NO=68&BOARD_SEQ=7&BBS_SEQ='
    : 'https://kle.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=310&SITE_NO=54&BOARD_SEQ=1&BBS_SEQ='
  return url.startsWith(prefix) && /^[1-9]\d{0,11}$/.test(url.slice(prefix.length))
}

export function validResolution(scope: Scope, value:Resolution) {
  if (scope.year === 2017) {
    if (value.kind !== 'credits' || scope.department !== '간호학과') return false
    const {required,elective,liberal,foundation,total} = value
    return Object.keys(value).length === 6 && total === 135 && required+elective+liberal === total &&
      [required,elective,liberal,foundation].every(n => Number.isInteger(n) && n >= 0) &&
      required > foundation && liberal >= 26
  }
  if (scope.year !== 2026 || !watchedMajors.includes(scope.department) || value.kind !== 'assessment') return false
  return validAssessment(value)
}

export function validAssessment(value: Extract<Resolution,{kind:'assessment'}>) {
  const {options,scores} = value
  return Object.keys(value).length === 3 && Array.isArray(options) && options.length === new Set(options).size &&
    options.every(v => ['졸업논문','졸업시험','졸업작품'].includes(v)) &&
    scores && typeof scores === 'object' && !Array.isArray(scores) &&
    (options.length > 0 || Object.keys(scores).length > 0) &&
    Object.entries(scores).every(([key,n]) => {
      if (!Object.hasOwn(ranges,key) || typeof n !== 'number') return false
      const [min,max] = ranges[key as Language]
      return n >= min && n <= max && Number.isInteger(key === 'IELTS' ? 2*n : n)
    })
}

export function validCohortWatch(watch:CohortWatch) {
  try {
    return Object.keys(watch).length === 2 && Object.keys(watch.revisions).length === 4 &&
      Object.keys(initialRevisions).every(key => {
        const seq = Number(key) as keyof typeof initialRevisions
        const revision = watch.revisions[seq]
        return Number.isSafeInteger(revision) && revision >= initialRevisions[seq] && revision < 1e9
      }) && Array.isArray(watch.entries) && watch.entries.length === watchTargets.length &&
      watchTargets.every(({year,department}) => {
        const entry = watch.entries.find(e => e.year === year && e.department === department)
        if (!entry) return false
        const keys = Object.keys(entry).length
        if (entry.status === 'pending') return keys === 3
        if (!allowedSource(entry,entry.url)) return false
        if (entry.status === 'review') return keys === 4
        return entry.status === 'applied' && keys === 5 && validResolution(entry,entry.result)
      })
  } catch { return false }
}

export function describeResolution(value:Resolution) {
  if (value.kind === 'credits') {
    const base = value.foundation ? '(전공기초 ' + value.foundation + '학점 포함)' : ''
    return '졸업 총 135학점 · 교양 ' + value.liberal + '학점, 전필 ' + value.required + '학점' + base +
      ', 전선 ' + value.elective + '학점이에요.'
  }
  const scores = Object.entries(value.scores).map(([exam,score]) => exam+' '+score+(exam === 'HSK' ? '급' : ''))
  const choices = [...value.options]
  const all = scores.length ? [...choices,'공인어학성적'] : choices
  return all.join(' · ') + (all.length > 1 ? ' 중 하나를 충족해야 해요.' : ' 요건을 충족해야 해요.') +
    (scores.length ? ' 인정 하한은 ' + scores.join(', ') + '입니다.' : '')
}
