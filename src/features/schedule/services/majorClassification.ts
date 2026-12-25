import type { GraduationRequirement } from '../constants/graduationRequirements.ts'
import { checkedGuidance, guidanceFor } from '../constants/departmentGuidance.ts'
import type { CatalogCourse } from '../types/courseCatalog.ts'
import type { ScheduleCourse } from '../types/schedule.ts'
import { normalizeDepartment, normalizeName } from '../utils/academicNames.ts'
import { sumCredits } from '../utils/earnedCredits.ts'
import type { RequiredMajorCourse } from './requiredMajorCourses.ts'

type Subject = Pick<ScheduleCourse, 'name' | 'subjectCode'>
type MajorRecord = Subject & Pick<ScheduleCourse, 'category' | 'detail'>
type Offering = Subject & Pick<CatalogCourse, 'department' | 'classification'>

function matchesSubject(course: Subject, item: {code: string; name: string}) {
  const code = course.subjectCode?.trim().toUpperCase()
  return code ? code === item.code : normalizeName(course.name ?? '') === normalizeName(item.name)
}

// 학수번호가 없는 직접 입력 과목만 해당 학과·연도에서 이름이 유일할 때 대조한다.
function subjectLookup(required: RequiredMajorCourse[], guidance?: ReturnType<typeof checkedGuidance>) {
  const byCode = new Map<string, RequiredMajorCourse>()
  const byName = new Map<string, RequiredMajorCourse | undefined>()
  for (const item of required) {
    byCode.set(item.id.trim().toUpperCase(), item)
    const name = normalizeName(item.name)
    byName.set(name, byName.has(name) ? undefined : item)
  }
  for (const alias of guidance?.renamed ?? []) {
    const item = byCode.get(alias.original)
    if (!item) continue
    byCode.set(alias.code, item)
    const name = normalizeName(alias.name)
    byName.set(name, byName.has(name) ? undefined : item)
  }
  return (course: Subject) => {
    const code = course.subjectCode?.trim().toUpperCase()
    return code ? byCode.get(code) : byName.get(normalizeName(course.name ?? ''))
  }
}

export function classifyMajorCourses(majorCourses: ScheduleCourse[], requirement: GraduationRequirement, required: RequiredMajorCourse[]) {
  const reviewNote = required.find(item => item.reviewNote)?.reviewNote
  // 지정 과목의 합이 최저학점보다 큰 경우 원문을 대조한 학과·학번·학수번호 조합만 허용한다.
  const guidance = checkedGuidance(requirement.year, requirement.department, requirement.majorRequired, required)
  const verified = requirement.majorRequired === 0 || (guidanceFor(requirement.year, requirement.department)
    ? Boolean(guidance) : required.length > 0 && !reviewNote && required.every(item => item.handbookPage))
  const findSubject = subjectLookup(required, guidance)
  const matched = new Map<string, ScheduleCourse>()
  for (const course of majorCourses) {
    const item = findSubject(course)
    if (!item || (!verified && !item.choice && course.detail !== '전필')) continue
    const previous = matched.get(item.id)
    if (!previous || (!previous.subjectCode?.trim() && course.subjectCode?.trim())) matched.set(item.id, course)
  }

  // 18학번 공통 실험은 미이수자만 대체 가능하다. 신청 대상과 전필 처리된 이수 내역을 분리한다.
  const alternatives = (guidance?.substitutes ?? []).filter(item => !matched.has(item.original)).map(item => {
    const course = majorCourses.find(c => matchesSubject(c, item))
    return { ...item, course }
  })
  const accepted = alternatives.find(item => item.course?.detail === '전필')
  if (accepted?.course) matched.set(accepted.original, accepted.course)

  const fixed = required.filter(item => !item.choice)
  const requiredCredits = new Set(verified
    ? fixed.flatMap(item => matched.get(item.id) ?? [])
    : majorCourses.filter(course => course.detail === '전필'))
  // 별도 지정된 생리학1은 변경 대상이다. 생리학과의 대체 관계는 17학번에만 명시돼 있다.
  const candidate = guidance?.creditOnly
  const creditOnly = candidate && !matched.has(candidate.original)
    ? majorCourses.find(c => matchesSubject(c, candidate)) : undefined
  if (creditOnly) requiredCredits.add(creditOnly)
  // 선택군은 전필로 기록된 과목부터 배정하고 초과분과 필수 전선은 전선으로 한 번만 센다.
  const labels = new Set(required.flatMap(item => item.choice ? [item.choice.label] : []))
  const choices = [...labels].map(label => {
    const items = required.filter(item => item.choice?.label === label)
    const { count, elective } = items[0].choice!
    const taken = items.flatMap(item => matched.get(item.id) ?? [])
      .sort((a, b) => Number(b.detail === '전필') - Number(a.detail === '전필'))
    taken.forEach((course, i) => {
      if (!elective && i < count) requiredCredits.add(course)
      else requiredCredits.delete(course)
    })
    return { label, items, count, elective, completed: Math.min(taken.length, count) }
  })

  const majorCount = fixed.length + choices.reduce((sum, group) => sum + group.count, 0)
  // 한 선택군의 후보가 여러 개 남아도 실제로 더 골라야 할 수만 합산한다.
  const missing = fixed.filter(item => !matched.has(item.id))
  const groups = choices.map(group => ({
    ...group,
    remaining: group.count - group.completed,
    available: group.items.filter(item => !matched.has(item.id)),
  }))
  const remaining = missing.length + groups.reduce((sum, group) => sum + group.remaining, 0)
  const completedCount = majorCount - remaining
  const checklist = { missing, groups, remaining, completed: required.filter(item => matched.has(item.id)) }
  const requiredHere = sumCredits([...requiredCredits])
  const common = guidance ? sumCredits(guidance.commonIds.flatMap(id => matched.get(id) ?? [])) : 0
  const split = guidance && {
    common, department: requiredHere - common, guidance, alternatives, accepted, creditOnly,
    met: common >= guidance.commonCredits && requiredHere - common >= guidance.departmentCredits,
  }
  const appliedDetails = new Map<MajorRecord, string>(majorCourses.map(course =>
    [course, requiredCredits.has(course) ? '전필' : '전선']))
  const appliedAsRequired = majorCourses.filter(course => course.detail === '전선' && requiredCredits.has(course))
  const appliedAsElective = majorCourses.filter(course => course.detail === '전필' && !requiredCredits.has(course))

  // 원본 개설·성적 구분은 보존한다. 이수 전인 선택군은 실제 배정 과목과 구별해 표시한다.
  function majorCourseNote(course: MajorRecord | Offering) {
    const catalog = 'classification' in course
    const detail = catalog ? course.classification : course.detail
    if (!verified || !course.name?.trim() || (!catalog && course.category !== 'major') || !['전필', '전선'].includes(detail)) return
    if (guidance?.substitutes) {
      const alternative = alternatives.find(a => matchesSubject(course, a))
      if (alternative && !accepted) return '2018학번 바이오융합기초실험 대체 · 전필 변경 신청 필요'
      if (candidate && matchesSubject(course, candidate) && !matched.has(candidate.original)) {
        return '학과 공지 · 전필 변경 대상, 기존 생리학 대체 여부 확인'
      }
    }
    const item = findSubject(course)
    if (catalog && !item && normalizeDepartment(course.department) !== normalizeDepartment(requirement.department)) return
    const planned = !item || item.choice?.elective ? '전선' : item.choice ? '전필 선택군' : '전필'
    const applied = catalog ? planned : appliedDetails.get(course) ?? planned
    if (detail !== applied) return requirement.year + '학년도 요람 기준 ' + applied
  }

  return {
    majorCourses, fixed, choices, majorCount, completedCount, checklist, completedMajorIds: new Set(matched.keys()),
    reviewNote, verified, split, requiredHere, appliedAsRequired, appliedAsElective, majorCourseNote, findSubject,
  }
}

export type MajorCourseNote = ReturnType<typeof classifyMajorCourses>['majorCourseNote']
export type MajorChecklist = ReturnType<typeof classifyMajorCourses>['checklist']
