import { getGraduationRequirement, getLiberalCurriculumAreas, matchesRequiredLiberal, type GraduationRequirement } from '../constants/graduationRequirements.ts'
import { additionalMajorCategories } from '../constants/academicTerms.ts'
import type { AdditionalPrograms } from '../utils/curriculum.ts'
import { primaryMajorGuide } from '../data/graduationRequirementData.ts'
import { handbookSources, noticesFor } from '../data/programUpdates.ts'
import { criterionAreaKeys, inferLiberalArea } from '../constants/liberalAreas.ts'
import type { ScheduleCourse } from '../types/schedule.ts'
import { englishRequirement, overlappingCourses, programRules } from './programRules.ts'
import { classifyMajorCourses } from './majorClassification.ts'
import { additionalMajorCourses } from './additionalMajorCourses.ts'
import { departmentChecks } from './departmentChecks.ts'
import { guidanceFor } from '../constants/departmentGuidance.ts'
import { majorCreditBreakdown, summarizeGrades, sumCredits } from '../utils/earnedCredits.ts'
import type { Transfer } from '../../../shared/api/campus.ts'
import type { RequiredMajorCourse, RequiredMajorIndex } from './requiredMajorCourses.ts'

// 두 화면 모두 전체 재수강을 정리한 뒤 남은 전필·전선만 선발 연도의 요람과 비교한다.
export function additionalMajorProgress(
  summaries: ReturnType<typeof summarizeGrades>['additionalMajors'],
  programs: AdditionalPrograms = {},
  earned: ScheduleCourse[] = [],
  index?: RequiredMajorIndex,
  rules?: ReturnType<typeof programRules>,
  primaryRequired: RequiredMajorCourse[] = [],
) {
  return additionalMajorCategories.map(category => {
    const summary = summaries.find(item => item.category === category)
    const program = programs[category]
    const rule = rules ? rules[category]?.rule : program && getGraduationRequirement(program.department, program.year)
    const selection = rules?.[category]?.selection
    const target = selection?.blocked ? null : rule?.[category] ?? null
    const required = summary?.required ?? 0
    const elective = summary?.elective ?? 0
    const credits = required + elective
    return {
      category, program, required, elective, credits, target, selection, change:rules?.[category]?.change,
      checklist: rule && target ? additionalMajorCourses(category, rule, earned, index, primaryRequired) : null,
      notices: rule && target ? departmentChecks(rule, category, earned) : [],
      active: Boolean(summary || program),
      gpa: summary?.gpa ?? null,
      remaining: target === null ? null : Math.max(0, target - credits),
    }
  })
}

export type AdditionalMajorProgress = ReturnType<typeof additionalMajorProgress>[number]

export function primaryMajorProgress(
  earned: ScheduleCourse[], requirement: GraduationRequirement, transfer: Transfer | null = null,
  programs: AdditionalPrograms = {},
) {
  const courses = earned.filter(course => course.category === 'major' && ['전필', '전선'].includes(course.detail))
  const credits = sumCredits(courses) + (transfer?.required ?? 0) + (transfer?.elective ?? 0)
  // 부전공은 선발 전의 원전공 기준을 바꾸지 않으므로 둘 다 있으면 다전공 기준이 유지된다.
  const rules = programRules(requirement, programs)
  const category = additionalMajorCategories.find(key => rules[key])
  // 편입생은 교육과정 연도만으로 실제 입학 학번을 판단할 수 없다.
  const english = !transfer ? englishRequirement(requirement) : undefined
  const note = !transfer && noticesFor(requirement.department,requirement.year,'major').find(n => n.mandatory)
  const mandatory = note && note.mandatory ? {...note.mandatory, title:note.title, url:note.url} : english
  const missingMultiple = Boolean(mandatory && (!rules.multiple || rules.multiple.selection?.blocked))
  const showPrimary = Boolean(category || mandatory)
  const year = category && programs[category]?.year
  const book = year ? handbookSources[year] : undefined
  const policy = book?.primary
  const page = category === 'multiple' ? policy?.multiplePage : policy?.minorPage
  const source = mandatory ? { title: mandatory.title, url: mandatory.url }
    : book && page ? { title: year + '학년도 요람 ' + page + '쪽', url: book.url }
    : category === 'multiple' ? { title: '학교 다전공 학사안내', url: primaryMajorGuide.url } : null

  // 전출 제한 및 면허 과정은 일반 학과의 원전공 감면을 확정하지 않는다.
  const selection = rules.multiple?.selection
  const review = category === 'multiple' && (Boolean(selection?.blocked) || ['유아교육과', '의예과', '의학과', '간호학과'].includes(requirement.department))
  const combined = category === 'multiple' && !review && !mandatory
  const minimum = mandatory ? mandatory.required + mandatory.elective
    : combined ? policy?.credits ?? primaryMajorGuide.credits : requirement.majorTotal
  const target = transfer ? Math.max(66, minimum) : minimum
  let explanation = ''
  if (mandatory) {
    explanation = requirement.department + ' · 전필 ' + mandatory.required + '학점과 전선 ' + mandatory.elective + '학점, 정규 다전공 이수가 필수예요.'
    if (english) explanation += ' 부전공·Lego-Convergence·Micro-Degree로 대체할 수 없어요.'
  } else if (selection?.blocked) {
    explanation = selection.message + ' 주전공은 기존 기준을 유지해요.'
  } else if (review) {
    explanation = '전출 제한과 자격 요건을 확인해야 하는 학과예요. 주전공은 기존 기준으로 표시합니다.'
  } else if (combined && transfer) {
    explanation = '편입 전공 최저 66학점을 적용했어요. 다전공과 함께 이수할 때의 인정 범위는 학과에 확인해 주세요.'
  } else if (combined) {
    explanation = '다전공을 선택해 주전공은 전필·전선 합산 ' + target + '학점을 적용해요.'
    if (policy) explanation += ' 사범대 기준은 ' + policy.educationCredits + '학점이에요.'
  } else if (category === 'minor') {
    explanation = '부전공은 선발 전의 주전공 이수 기준을 그대로 적용해요.'
  }
  return {
    category, courses, credits, target, remaining: Math.max(0, target - credits),
    combined, review, source, explanation, rules, english, mandatory, missingMultiple, showPrimary,
    notices: showPrimary ? departmentChecks(requirement, 'major', earned, Boolean(transfer)) : [],
    requiredTarget: mandatory?.required ?? requirement.majorRequired,
    electiveTarget: mandatory?.elective ?? requirement.majorElective,
  }
}

export function primaryCreditText(primary: ReturnType<typeof primaryMajorProgress>) {
  const { credits, target, remaining } = primary
  return '주전공 ' + credits + ' / ' + target + '학점 · ' + (remaining ? remaining + '학점 남음' : '학점 충족')
}

export function primaryCourseText({ checklist }: ReturnType<typeof auditGraduation>['primary']) {
  const { verified, needsReview, remaining, completed, groups } = checklist
  const label = groups.some(group => group.elective) ? '필수 과목' : '전필'
  if (!verified) return '전필 확인 필요'
  if (!remaining && !completed.length) return '지정 전필 없음'
  if (needsReview) return label + ' 대조 · 미이수 ' + remaining + '과목'
  return label + (remaining ? ' ' + remaining + '과목 남음' : ' 이수 완료')
}

export function auditGraduation(
  courses: ScheduleCourse[], requirement: GraduationRequirement, required: RequiredMajorCourse[],
  transfer: Transfer | null = null, programs: AdditionalPrograms = {}, index?: RequiredMajorIndex,
) {
  // 학과가 중복수강으로 명시한 명칭 변경만 같은 학수번호로 묶는다. 선택 가능한 대체과목은 별개다.
  const guidance = guidanceFor(requirement.year, requirement.department)
  const renamed = guidance?.renamed
  const grades = summarizeGrades(courses, renamed && new Map(renamed.map(c => [c.code, c.original])))
  const progress = primaryMajorProgress(grades.earned, requirement, transfer, programs)
  const overlaps = overlappingCourses(grades.earned, progress.rules)
  const earned = overlaps.size ? grades.earned.filter(course => !overlaps.has(course)) : grades.earned
  const campusCredits = overlaps.size ? sumCredits(earned) : grades.credits
  const repeated = grades.repeated
  const additionalMajors = overlaps.size ? grades.additionalMajors.map(summary =>
    ({...summary, ...majorCreditBreakdown(earned, summary.category)})) : grades.additionalMajors
  const totalCredits = campusCredits + (transfer?.total ?? 0)
  const { courses: major, target: majorTarget, credits: majorTotal } = progress
  // 선발 연도는 원전공 최저학점에 적용한다. 주전공 지정 과목은 본인 교육과정표로 대조한다.
  const { checklist, ...classification } = classifyMajorCourses(major, requirement, required)
  const additionalProgress = additionalMajorProgress(additionalMajors, programs, earned, index, progress.rules,
    classification.verified ? checklist.completed.filter(item => !item.choice) : [])
  const exceedsTarget = progress.combined && requirement.majorRequired > majorTarget
  const primary = {
    ...progress,
    checklist: {
      ...checklist,
      verified: classification.verified,
      needsReview: progress.review || (exceedsTarget && checklist.remaining > 0) || !!transfer?.required || !classification.verified,
      exceedsTarget,
    },
  }
  const certificate = required.find((item) => item.requiresCertificate)
  const medicine = ['의예과', '의학과'].includes(requirement.department)
  const handbookPages = [...new Set(required.flatMap((item) => item.handbookPage ? [item.handbookPage] : []))]
  const majorRequired = classification.requiredHere + (transfer?.required ?? 0)
  const majorElective = majorTotal - majorRequired
  const split = classification.split
  // 학점표의 전필 최저치를 넘겨도 전선으로 자동 이관된다고 단정할 수 없다.
  const electiveReview = Boolean(split && !primary.combined && majorRequired > primary.requiredTarget
    && majorElective < primary.electiveTarget && majorTotal >= majorTarget)
  const majorVerified = !primary.checklist.needsReview && !certificate && !medicine && checklist.remaining === 0

  const liberal = earned.filter((course) => course.category === 'liberal')
  const liberalTotal = sumCredits(liberal)
  const categories = {
    basic: { detail: '기초', target: requirement.liberalBasic },
    advanced: { detail: '심화', target: requirement.liberalAdvanced },
    culture: { detail: '소양', target: requirement.liberalCulture },
  }
  const areas = transfer ? [] : getLiberalCurriculumAreas(requirement.year, requirement.department).map((area) => {
    const { detail, target } = categories[area.key]
    const inArea = liberal.filter((course) => course.detail === detail)
    const current = sumCredits(inArea)
    const criteria = area.criteria.map((criterion) => {
      const keys = criterionAreaKeys(criterion.label)
      const matches = inArea.filter((course) => keys.includes(inferLiberalArea(course, requirement.year)))
      const credits = sumCredits(matches)
      const groups = (criterion.requiredGroups ?? []).map((group) => ({
        label: group.label,
        completed: group.alternatives.some((name) => matches.some((course) => matchesRequiredLiberal(course, name))),
      }))
      const completed = credits >= criterion.minimumCredits && groups.every((group) => group.completed)
      return { ...criterion, credits, completed, groups }
    })
    const completedCount = criteria.filter((criterion) => criterion.completed).length
    const minimumCount = area.key === 'advanced' ? 4 : criteria.length
    const completed = current >= target && completedCount >= minimumCount
    return { ...area, criteria, current, target, completedCount, minimumCount, completed }
  })
  // 다전공 원전공 최저학점은 전필·전선 합산이다. 단일전공의 전선 목표를 중복 적용하지 않는다.
  const baseCreditReady = totalCredits >= requirement.graduation
    && majorTotal >= majorTarget
    && (primary.combined || (majorRequired >= primary.requiredTarget && majorElective >= primary.electiveTarget
      && (!split || split.met || Boolean(transfer?.required))))
    && (Boolean(transfer) || liberalTotal >= requirement.liberal)
    && areas.every((area) => area.current >= area.target)
  const additionalReady = !primary.missingMultiple && additionalProgress.every(item => !item.program || item.remaining === 0)
  const additionalCoursesReady = additionalProgress.every(item => !item.program || item.checklist?.satisfied)
  const departmentReview = Boolean(guidance) || [primary, ...additionalProgress].some(item => item.notices.some(note => note.confirm))
  const creditReady = baseCreditReady && additionalReady
  const allReady = !transfer && !primary.review && creditReady && additionalCoursesReady && majorVerified && areas.every((area) => area.completed)
  return {
    primary, additionalProgress, baseCreditReady, additionalReady, additionalCoursesReady, departmentReview, electiveReview, overlaps,
    ...classification, campusCredits, majorTarget, totalCredits, majorRequired, majorElective, majorTotal, additionalMajors,
    liberalTotal, handbookPages, certificate, areas, repeated, creditReady, allReady, medicine,
  }
}
