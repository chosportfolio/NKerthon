import type { ChatResponse } from '../types/assistant.ts'
import type { ScheduleCourse } from '../../schedule/types/schedule.ts'
import { categoryLabels } from '../../schedule/constants/academicTerms.ts'
import type { Transfer } from '../../../shared/api/campus.ts'
import { getEarnedCourses } from '../../schedule/utils/earnedCredits.ts'
import { auditGraduation, primaryCreditText } from '../../schedule/services/graduationAudit.ts'
import { guidanceFor } from '../../schedule/constants/departmentGuidance.ts'
import type { AdditionalPrograms } from '../../schedule/utils/curriculum.ts'
import { getGraduationRequirement, inferAdmissionYear } from '../../schedule/constants/graduationRequirements.ts'
import { handbookSources } from '../../schedule/data/programUpdates.ts'

const transferUrl = 'https://www.kku.ac.kr/cms/FR_CON/index.do?CONTENTS_NO=3&MENU_ID=1320&P_TAB_NO=3'
export function quickAnswer(answer: string, title: string, url = ''): ChatResponse {
  return { answer, bubbles:[answer], sources:[{ n:[1], title, url, kind:url ? 'page' : 'timetable',
    note:url ? '학교 공식 자료' : '입력한 시간표 기준', page:null, cited:true }], answerId:null, autoFlag:null, clarify:null }
}

export function creditAnswer(question: string, courses: ScheduleCourse[], department: string, studentNumber: string, transfer: Transfer | null, programs?: AdditionalPrograms) {
  const q = question.replace(/\s/g,'')
  if (/편입/.test(q) && /(교양|전적대|전공학점|학점인정)/.test(q) && !/의학|특별|외국|간호/.test(q)) {
    return quickAnswer('일반·학사편입생은 필수교양을 포함한 교양 전체를 이수한 것으로 인정해요. 학과에서 별도 교양을 지정할 수 있어요. 전공은 최소 66학점이며 전적대 전공 인정은 최대 15학점입니다. 학교가 승인한 총학점은 졸업 이수 현황에서 등록하세요.', '학교 편입학 인정 기준',transferUrl)
  }
  const overview = /^(?:내|우리|저|제|학과|전공|졸업|하려면|학점|요건|조건|몇|어떻게|돼|필요|해|야|이|은|는|얼마|알려줘|[?!.])+$/.test(q)
    && /졸업(요건|조건|학점|하려면)/.test(q)
  const primaryOnly = /^(?:내|제|지금|현재|주전공|원전공|전공|취득|이수|한|남은|남았|남아|학점|몇|을|이|은|는|얼마|더|필요|야|해|지|어|알려줘|[?!.])+$/.test(q)
    && /주전공|원전공/.test(q) && q.includes('학점')
  if (overview || primaryOnly) {
    const year = inferAdmissionYear(studentNumber)
    const rule = getGraduationRequirement(department, year)
    if (!rule) return quickAnswer('학과와 입학연도를 알려주세요. 졸업 이수 현황에서 두 항목을 선택해도 돼요.', '내 학점 계산기')
    // 빠른 답변은 과목별 전필 판정을 제외하고 계산기의 학점과 공지 적용 범위를 공유한다.
    const {primary, additionalProgress} = auditGraduation(courses, rule, [], transfer, programs)
    const guidance = guidanceFor(year, rule.department)
    const designated = guidance ? '\n전필 최저학점과 지정 ' + (guidance.commonIds.length + Object.keys(guidance.offered).length)
      + '과목을 따로 확인해야 해요. 졸업 이수 현황에서 과목별 내역과 학과 공지를 확인하세요.' : ''
    if (primaryOnly || primary.showPrimary) {
      const total = primaryOnly ? '' : '졸업 총 ' + rule.graduation + '학점 · ' + (transfer ? '편입 인정 ' + transfer.total : '교양 ' + rule.liberal) + '학점\n'
      const notes = primaryOnly ? [] : [...primary.notices, ...additionalProgress.flatMap(item => item.notices)]
      const details = notes.map(note => note.title + ' · ' + note.description)
      const selectionSources = []
      for (const { category, selection } of additionalProgress) {
        if (!selection?.blocked || (primaryOnly && category === 'minor')) continue
        if (!primary.explanation.includes(selection.message)) details.push(categoryLabels[category] + ' · ' + selection.message)
        selectionSources.push(...selection.sources)
      }
      const answer = quickAnswer([total + primaryCreditText(primary) + designated, primary.explanation, ...details,
        '졸업 이수 현황에서 학과별 지정 과목과 선발 조건을 확인할 수 있어요.'].filter(Boolean).join('\n'),
        year + '학년도 ' + rule.department + ' 학사요람', handbookSources[year].url)
      if (primary.source && primary.source.url !== handbookSources[year].url) {
        answer.sources.push({...answer.sources[0], ...primary.source, n:[2]})
      }
      for (const {title, url} of [...selectionSources, ...notes]) {
        if (!answer.sources.some(source => source.url === url)) {
          answer.sources.push({...answer.sources[0], title, url, n:[answer.sources.length + 1]})
        }
      }
      return answer
    }
    const areas = transfer ? '편입 인정 '+transfer.total+'학점을 포함해 계산해요. 편입 유형별 전공 요건과 학과에서 지정한 과목도 따로 확인해야 해요.'
      : '전공 '+rule.majorTotal+'학점(전공필수 '+rule.majorRequired+'학점 포함), 교양 '+rule.liberal+'학점이 필요해요. 학점 외 졸업 요건은 별도예요.'
    return quickAnswer(year+'학년도 '+rule.department+' 기준으로 졸업에 필요한 총학점은 '+rule.graduation+'학점이에요.\n'+areas+designated,
      year+'학년도 학사요람',handbookSources[year].url)
  }
  if (!/^(?:나|내|저|제|지금|현재|총|졸업|까지|취득|이수|한|남은|남았|남아|학점|몇|을|이|은|는|하|려면|얼마|더|필요|야|해|지|어|알려줘|[?!.])+$/.test(q) ||
      !q.includes('학점') || !/(남|취득|이수|졸업까지)/.test(q)) return
  const year = inferAdmissionYear(studentNumber)
  const rule = getGraduationRequirement(department,year)
  const audit = rule && programs ? auditGraduation(courses, rule, [], transfer, programs) : null
  const total = (audit?.totalCredits ?? (getEarnedCourses(courses).credits + (transfer?.total ?? 0)))
  const label = '입력한 성적 기준으로 총 ' + total + '학점' + (transfer ? ' (편입 인정 ' + transfer.total + '학점 포함)' : '') + '을 취득했어요.'
  if (!rule) return quickAnswer(label + ' 졸업 이수 현황에서 교육과정 연도와 학과를 선택해 주세요.', '내 학점 계산기')
  const summary = audit?.overlaps.size ? '전공 간 동명 과목을 한 번만 반영한 졸업 인정 학점은 ' + total + '학점이에요.' : label
  return quickAnswer(summary + '\n' + year + '학년도 ' + rule.department + ' 기준 총 ' + rule.graduation + '학점까지 ' +
    Math.max(0,rule.graduation-total) + '학점 남았어요. ' + (transfer ? '편입 학년의 교육과정이 맞는지, 전공 66학점 이상과 별도 지정 과목을 확인하세요.' :
    '전공·교양 영역과 학점 외 조건은 졸업 이수 현황에서 따로 확인하세요.'), year + '학년도 학사요람',handbookSources[year].url)
}
