import { additionalMajorCategories, type AdditionalMajorCategory } from '../constants/academicTerms.ts'
import { getGraduationRequirement, type GraduationRequirement } from '../constants/graduationRequirements.ts'
import { selectionNotices } from '../data/graduationRequirementData.ts'
import { handbookSources, noticesFor, programFeed } from '../data/programUpdates.ts'
import type { ScheduleCourse } from '../types/schedule.ts'
import { normalizeDepartment, normalizeName } from '../utils/academicNames.ts'
import type { AdditionalPrograms, ProgramChoice } from '../utils/curriculum.ts'

export const englishNotice = 'https://kuell.kku.ac.kr/cms/FR_CON/BoardView.do?BBS_SEQ=36658&BOARD_SEQ=1&MENU_ID=160&SITE_NO=60'
export const businessNotice = 'https://biz.kku.ac.kr/cms/FR_CON/BoardView.do?BBS_SEQ=15249&BOARD_CATEGORY_NO=&BOARD_SEQ=2&CONTENTS_NO=&MENU_ID=90&P_TAB_NO=&SITE_NO=18&TAB_NO='

// '전공'에서 '학과'로 바뀐 경우까지 포함한다. 미디어영상학과와 미디어콘텐츠학과는 별개다.
const design = new Set([
  '산업디자인', '실내디자인', '패션디자인', '시각영상디자인', '미디어콘텐츠', '조형예술',
  '뷰티디자인', '시각광고디자인', '영상디자인', '도자디자인', '금속디자인', '회화',
])
const athletics = new Set(['스포츠건강', '골프산업', '생활체육', '골프지도'])
const inboundRestrictions2026Spring = new Set([
  '배터리반도체융합산업전공', 'AI빅데이터전공', '스마트푸드테크산업전공',
  '다문화·한국어교육전공', '상담심리전공', '창업경영전공',
])
const outboundRestrictions2026Fall = new Set(['국제경영학과', '미디어영상학과', 'K뷰티디자인학과', '애니메이션학과'])

function field(department: string) {
  const key = normalizeDepartment(department)
  return design.has(key) ? '미술' : athletics.has(key) ? '체육' : null
}

// 선발 시점이 다른 재학생의 기존 기록을 건드리지 않는다. 공지에 명시된 연도와 방향만 제한한다.
export function selectionRule(primary: string, choice: ProgramChoice) {
  const { year, semester, department } = choice
  const current = programFeed?.selections.filter(item => item.year === year) ?? []
  if (current.length && (year > 2026 || current.length === 2 || current.some(s => s.semester === semester))) {
    const target = field(department)
    const messages = current.map(item => item.outbound.includes(primary)
      ? primary + ' 전출이 제한돼요.'
      : item.inbound.includes(department) ? department + ' 전입이 제한돼요.'
      : item.sameField && target && target !== field(primary) ? target + '계열 학생만 ' + department + '에 신청할 수 있어요.' : '')
    const askSemester = new Set(messages).size > 1
    const sources = current.map(({title,url})=>({title,url}))
    if (askSemester && !semester) return {askSemester, sources, blocked:true, message:'학기별 제한이 달라요. 선발 학기를 선택해 주세요.'}
    const index = semester ? current.findIndex(s => s.semester === semester) : 0
    if (index < 0) return {askSemester:true, sources, blocked:true, message:'해당 학기의 선발 기준을 확인할 수 없어요.'}
    const reason = messages[index]
    if (!reason && !askSemester) return null
    const message = reason ? (askSemester ? year + '학년도 ' + semester + '학기 · ' : '') + reason : '해당 학기의 제한 목록에 이 조합은 없어요.'
    return {askSemester, sources, blocked:Boolean(reason), message}
  }
  const term = year + '-' + (semester ?? 2)
  const url = selectionNotices[term]
  if (!url) return null
  const period = (value: string) => ({ title: value.replace('-', '학년도 ') + '학기 선발 공지', url: selectionNotices[value] })
  const restricted = (message: string) => ({ message, blocked: true, askSemester: false, sources: [period(term)] })
  const medicine = ['의예과', '의학과'].includes(primary)
  if (primary === '간호학과' || (medicine && year >= 2025)) {
    return restricted(primary + '는 다전공·부전공 전출이 제한돼요.')
  }
  const target = field(department)
  if (target && target !== field(primary)) {
    return restricted(target + '계열 학생만 ' + department + '에 다전공·부전공을 신청할 수 있어요.')
  }
  const inbound = year === 2026 && inboundRestrictions2026Spring.has(department)
  const outbound = (year === 2024 && medicine) || (year === 2026 && outboundRestrictions2026Fall.has(primary))
  if (!inbound && !outbound) return null
  const blocked = !semester || (semester === 1 ? inbound : outbound)
  const message = !semester ? '학기별 제한이 달라요. 선발 학기를 선택해 주세요.'
    : !blocked ? '해당 학기의 제한 목록에 이 조합은 없어요.'
    : semester === 1 ? year + '학년도 1학기에는 ' + department + ' 전입이 제한돼요.'
    : year + '학년도 2학기에는 ' + primary + ' 전출이 제한돼요.'
  return { message, blocked, askSemester: true, sources: [period(year + '-1'), period(year + '-2')] }
}

export function programRules(primary: GraduationRequirement, programs: AdditionalPrograms) {
  function resolve(category: AdditionalMajorCategory) {
    const choice = programs[category]
    const rule = choice && getGraduationRequirement(choice.department, choice.year)
    if (!choice || !rule?.[category] || normalizeDepartment(rule.department) === normalizeDepartment(primary.department)) return null
    const { sameCoursePage, url } = handbookSources[rule.year]
    const overlapSource = sameCoursePage && { title: rule.year + '학년도 요람 ' + sameCoursePage + '쪽', url }
    const change = noticesFor(rule.department,rule.year,category).find(n => n.topic === 'credits')
    const applied = change?.credits && change.credits <= rule.majorTotal ? {...rule,[category]:change.credits} : rule
    return { rule:applied, change, selection: selectionRule(primary.department, { ...choice, department: rule.department }), overlapSource }
  }
  return { multiple: resolve('multiple'), minor: resolve('minor') }
}

export function englishRequirement(primary: GraduationRequirement) {
  const page = handbookSources[primary.year]?.englishMultiplePage
  if (primary.department === '영어문화학과' && page) {
    return { page, required: 12, elective: 28, url: englishNotice, title:'영어문화학과 2026학번부터 적용되는 졸업요건' }
  }
}

// 동일 학수번호 재수강을 정리한 뒤 서로 다른 전공에 같은 이름으로 남은 과목을 찾는다.
// 학적을 바꾸지 않고 졸업 계산에서만 주전공, 다전공, 부전공 순으로 한 번 배정한다.
export function overlappingCourses(earned: ScheduleCourse[], rules: ReturnType<typeof programRules>) {
  const byName = new Map<string, ScheduleCourse>()
  const overlaps = new Map<ScheduleCourse, { kept: ScheduleCourse; source: { title: string; url: string } }>()
  for (const course of earned) {
    if (course.category === 'major') byName.set(normalizeName(course.name), course)
  }
  for (const category of additionalMajorCategories) {
    const program = rules[category]
    if (!program || program.selection?.blocked) continue
    const source = program.overlapSource
    if (!source) continue
    for (const course of earned) {
      if (course.category !== category) continue
      const name = normalizeName(course.name)
      const kept = byName.get(name)
      if (kept && kept.category !== category) overlaps.set(course, {kept, source})
      else byName.set(name, course)
    }
  }
  return overlaps
}
