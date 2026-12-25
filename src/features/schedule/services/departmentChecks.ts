import type { AdditionalMajorCategory } from '../constants/academicTerms.ts'
import { bioChangeUrl, fashionRules, guidanceFor } from '../constants/departmentGuidance.ts'
import type { GraduationRequirement } from '../constants/graduationRequirements.ts'
import type { ScheduleCourse } from '../types/schedule.ts'
import { normalizeName } from '../utils/academicNames.ts'
import { businessNotice, englishRequirement } from './programRules.ts'
import { noticesFor } from '../data/programUpdates.ts'

type Role = 'major' | AdditionalMajorCategory
type Route = {title: string; subjects: [string, string][]}
const computerRoutes: Route[] = [{title:'일반형·연구형', subjects:[['NDGE56030','소프트웨어종합설계'],['NDGE56031','프로젝트종합설계']]}]
type CourseCheck = { code: string; name: string; completed: boolean }
export type DepartmentCheck = {
  title: string
  url: string
  description: string
  routes?: { title: string; courses: CourseCheck[] }[]
  confirm?: boolean
}

// 교과목은 학수번호 우선으로 대조한다. 경로별 과목을 공통 전필이나 추가 학점으로 합산하지 않는다.
function matches(course: ScheduleCourse, code: string, name: string) {
  return course.subjectCode?.trim() ? course.subjectCode.trim().toUpperCase() === code
    : normalizeName(course.name) === normalizeName(name)
}

export function departmentChecks(
  rule: GraduationRequirement, role: Role, earned: ScheduleCourse[], transfer = false,
): DepartmentCheck[] {
  const { department, year } = rule
  const major = earned.filter(course => course.category === role && ['전필', '전선'].includes(course.detail))
  const routes = (options: Route[]) => options.map(({ title, subjects }) => ({
    title,
    courses: subjects.map(([code, name]) => {
      const pool = code.startsWith('BKSA') ? earned.filter(c => c.category === 'liberal') : major
      return { code, name, completed: pool.some(c => matches(c, code, name)) }
    }),
  }))
  const updates = noticesFor(department,year,role)
    .filter(n => !(transfer && n.topic === 'primary'))
  const checks: DepartmentCheck[] = updates.map(n => {
    const project = department === '컴퓨터공학과' && n.topic === 'project' && !n.exempt &&
      new URL(n.url).searchParams.get('BBS_SEQ') === '36670'
    const description = n.summary + (n.subjects ? ' · '+n.subjects.join(', ') : '')
      + (project ? ' 일반형·연구형은 아래 순서로 지도교수 과목을 수강하세요. 대체형은 IT조사보고서가 필요해요. 2017학번까지는 소프트웨어종합설계도 확인하세요.' : '')
      + (n.topic === 'primary' && department === '영어문화학과' && new URL(n.url).searchParams.get('BBS_SEQ') === '36658'
        ? ' 논문과 졸업일까지 유효한 어학성적도 제출해야 해요.' : '')
    return {title:n.title, url:n.url, description, confirm:n.topic !== 'credits' && !n.exempt,
      ...(project && {routes:routes(computerRoutes)})}
  })
  const has = (topic: string) => updates.some(n=>n.topic === topic)
  const english = role === 'major' && englishRequirement(rule)
  if (english && !has('primary')) checks.push({
    title: '2026학번부터 적용되는 영어문화학과 졸업요건', url: english.url, confirm: true,
    description: (transfer ? '편입생은 해당 학번 기준의 적용 여부를 학과에 확인하세요.'
      : '요람 ' + english.page + '쪽에 따라 정규 다전공을 이수해야 해요. 부전공·Lego-Convergence·Micro-Degree는 대체할 수 없어요.')
      + ' 논문과 졸업일까지 유효한 어학성적도 제출해야 해요.',
  })
  if (department === '문헌정보학과' && !has('exam')) checks.push({
    title: '문헌정보학과 졸업시험 안내',
    url: 'https://lis.kku.ac.kr/cms/FR_CON/BoardView.do?BBS_SEQ=36697&BOARD_SEQ=7&MENU_ID=340&SITE_NO=62',
    description: role === 'minor' ? '2026학년도 1학기 졸업시험 공지에서 부전공생은 응시 대상에서 제외돼요.'
      : '2026학년도 1학기 공지 기준으로 주전공·다전공생은 졸업시험 70점 이상 또는 학과가 인정하는 가산점·대체 요건을 확인하세요.',
    confirm: role !== 'minor',
  })
  // 학점표가 서로 다른 세 학과의 원문과 정정 절차도 추가 전공 카드에서 열 수 있게 한다.
  const guidance = guidanceFor(year, department)
  if (role !== 'major' && guidance) checks.push({
    title: guidance.title, url: guidance.url, description: guidance.summary, confirm: true,
  })
  if (role === 'minor') return checks

  if (department === '컴퓨터공학과' && !has('project')) checks.push({
    title: '컴퓨터공학과 2027학년도 4학년 졸업작품 안내',
    url: 'https://cs.kku.ac.kr/cms/FR_CON/BoardView.do?BBS_SEQ=36670&BOARD_SEQ=3&MENU_ID=140&SITE_NO=23',
    description: '주전공·다전공생 모두 지도교수 배정이 필요해요. 일반형·연구형은 아래 순서로 지도교수 담당 과목을 수강해요. 대체형은 IT조사보고서가 필요하며 2017학번까지는 소프트웨어종합설계 이수도 확인하세요.',
    routes: routes(computerRoutes),
    confirm: true,
  })
  if (department === '패션디자인학과') checks.push({
    title: fashionRules.title, url: fashionRules.url,
    description: '2024년 3월 개정 내규상 작품전과 논문 중 한 경로를 이수해요. 논문은 전년도 1학기 선발과 심사가 필요해요. 본인에게 적용되는 경로를 확인하세요.',
    routes: routes(fashionRules.routes), confirm: true,
  })
  if (department === '경영학과' && role === 'multiple' && year === 2021) checks.push({
    title: '2021학년도 경영학과 다전공 이수 안내', url: businessNotice, confirm: true,
    description: '전필을 포함해 45학점을 이수하고 논문 또는 논문 대체 어학성적을 제출해야 해요.',
  })
  if (department === '경영학과' && !has('thesis') && !(role === 'multiple' && year === 2021)) checks.push({
    title: '경영학과 2027년 2월 졸업예정자 안내',
    url: 'https://biz.kku.ac.kr/cms/FR_CON/BoardView.do?BBS_SEQ=36334&BOARD_SEQ=2&MENU_ID=90&SITE_NO=18',
    description: '논문을 어학성적으로 대체하는 다전공생은 해당 다전공 학과에도 성적표를 제출해야 해요.',
  })
  if (department === '소방방재융합학과' && !has('exam')) checks.push({
    title: '소방방재융합학과 2027년 2월 졸업시험 안내',
    url: 'https://fire.kku.ac.kr/cms/FR_CON/BoardView.do?BBS_SEQ=36578&BOARD_SEQ=1&MENU_ID=150&SITE_NO=35',
    description: '해당 졸업예정자 중 주전공·다전공생은 졸업시험 평균 70점 이상과 전 과목 낙제 없음을 확인하세요.',
  })
  if (department === '경제통상학과' && !has('thesis')) checks.push({
    title: '경제통상학과 2026년 8월 졸업예정자 안내',
    url: 'https://trade.kku.ac.kr/cms/FR_CON/BoardView.do?BBS_SEQ=36694&BOARD_CATEGORY_NO=&BOARD_SEQ=2&CONTENTS_NO=&MENU_ID=180&P_TAB_NO=&SITE_NO=77&TAB_NO=',
    description: '해당 졸업예정자의 주전공·다전공 모두 논문 또는 대체 어학성적 제출 대상이에요. 졸업 학기에 맞는 공지를 확인하세요.',
  })
  if (role === 'major' && year <= 2024 && ['바이오의약학과', '바이오의약학전공'].includes(department)) {
    const subjects = [
      ['BVHB16028','유기화학및실험1'], ['BVHB14687','생화학및실험1'], ['BVHB50301','약리학1'], ['BVHB52447','생리학1'],
    ]
    const changed = major.filter(c => c.detail === '전선' && subjects.some(([code, name]) => matches(c, code, name)))
    if (changed.length) checks.push({
      title: '바이오의약학과 2024학번까지 이수구분 변경', url: bioChangeUrl, confirm: true,
      description: changed.map(c => c.name).join(', ') + ' 과목을 전선으로 등록했어요. 공지의 4개 과목은 별도 학과장 서명 없이 전필 변경을 신청할 수 있어요. 실제 학적 변경은 학과 처리 후 확인하세요.',
    })
  }
  return checks
}
