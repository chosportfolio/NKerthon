import type { AdditionalMajorCategory } from '../constants/academicTerms.ts'
import type { GraduationRequirement } from '../constants/graduationRequirements.ts'
import { handbookSources, noticesFor } from '../data/programUpdates.ts'
import type { ScheduleCourse } from '../types/schedule.ts'
import { normalizeName } from '../utils/academicNames.ts'
import { classifyMajorCourses } from './majorClassification.ts'
import { businessNotice } from './programRules.ts'
import { getRequiredMajorCourses, type RequiredMajorCourse, type RequiredMajorIndex } from './requiredMajorCourses.ts'

export function additionalMajorCourses(
  category: AdditionalMajorCategory,
  rule: GraduationRequirement,
  earned: ScheduleCourse[],
  index?: RequiredMajorIndex,
  primaryRequired: RequiredMajorCourse[] = [],
) {
  const { year, department, majorRequired } = rule
  const source = handbookSources[year]
  const change = noticesFor(department,year,category).find(n => n.topic === 'credits')
  const business = category === 'multiple' && year === 2021 && department === '경영학과'
  const departmentNotice = change?.url ?? (business ? businessNotice : undefined)
  const required = change?.includeRequired ?? Boolean(change?.subjects?.length || (category === 'multiple' && (source.multipleIncludesRequired || business)))
  // 개설 강의의 이수 구분만으로 다른 학과 학생의 전필 과목을 지정하지 않는다.
  const candidates = index ? getRequiredMajorCourses(index, department, year, majorRequired) : []
  const verified = candidates.every(item => item.handbookPage) ? candidates : []
  const specified = change?.subjects
  const list = specified ? verified.filter(item => specified.includes(item.id)) : verified
  const incomplete = specified && (list.length !== specified.length || list.some(item=>item.choice))
  const courses = earned.filter(item => item.category === category && ['전필', '전선'].includes(item.detail))
  const check = classifyMajorCourses(courses, rule, list)
  // 경영학과 공지에서 주전공 공통 전필은 다전공 전선으로 대체한다. 후보를 임의로 확정하지 않는다.
  const replacements = business && required ? check.checklist.missing.filter(item =>
    primaryRequired.some(primary => primary.id === item.id || normalizeName(primary.name) === normalizeName(item.name))) : []
  const candidatesForReplacement = replacements.length ? courses.filter(course =>
    course.detail === '전선' && !check.findSubject(course)) : []
  const pages = [...new Set(list.flatMap(item => item.handbookPage ?? []))]
  return {
    category, year, department, required, departmentNotice, pages, ...check.checklist,
    missing: check.checklist.missing.filter(item => !replacements.includes(item)),
    remaining: check.checklist.remaining - replacements.length,
    replacements, candidatesForReplacement,
    hasRequirements: majorRequired > 0,
    verified: check.verified && !incomplete,
    reviewNote: incomplete ? '공지 지정 과목과 요람 과목표가 일치하지 않아 이수 판정을 보류했어요.' : check.reviewNote,
    findSubject: check.findSubject,
    completedMajorIds: check.completedMajorIds,
    satisfied: !required || (check.verified && !incomplete && check.checklist.remaining === 0),
  }
}

export type AdditionalCourseCheck = ReturnType<typeof additionalMajorCourses>
