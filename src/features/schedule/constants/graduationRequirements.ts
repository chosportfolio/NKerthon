import { admissionYears, graduationRequirementData, programFeed } from '../data/programUpdates.ts'
import { departmentName, normalizeDepartment, normalizeName as normalize } from '../utils/academicNames.ts'
import type { AdditionalMajorCategory } from './academicTerms.ts'

export type GraduationRequirement = {
  year: number
  department: string
  liberal: number
  liberalBasic: number
  liberalAdvanced: number
  liberalCulture: number
  majorRequired: number
  majorElective: number
  majorTotal: number
  graduation: number
  multiple: number | null
  minor: number | null
}

export type RequiredCourseGroup = {
  label: string
  alternatives: string[]
}

export type LiberalCurriculumArea = {
  key: 'basic' | 'advanced' | 'culture'
  label: string
  description: string
  highlights: string[]
  criteria: Array<{ label: string; minimumCredits: number; note?: string; requiredGroups?: RequiredCourseGroup[] }>
}

export { admissionYears }

export function departmentsForYear(year: number, category?: AdditionalMajorCategory) {
  return graduationRequirementData
    .filter((entry) => entry.year === year && entry.graduation > 0 && (!category || entry[category] !== null))
    .map((entry) => departmentName(entry.department))
    .sort((a, b) => a.localeCompare(b, 'ko'))
}

const liberalBreakdown: Record<number, { basic: number; advanced: number }> = {
  2017: { basic: 15, advanced: 8 },
  2018: { basic: 18, advanced: 8 },
  2019: { basic: 18, advanced: 8 },
  2020: { basic: 18, advanced: 8 },
  2021: { basic: 18, advanced: 8 },
  2022: { basic: 18, advanced: 8 },
  2023: { basic: 18, advanced: 8 },
  2024: { basic: 18, advanced: 8 },
  2025: { basic: 14, advanced: 8 },
  2026: { basic: 14, advanced: 8 },
}

const writingChoices = ['창의글쓰기', '실용글쓰기', '성찰글쓰기', '미디어글쓰기']
const presentationChoices = [
  '비판적사고와토론',
  '공감적소통과발표',
  '열린사고와실용적말하기',
  '협력적사고와토의',
]
const aiDataChoices = ['컴퓨팅적사고', '데이터리터러시', 'AI리터러시', '빅데이터의기초', '프로그래밍의기초']

// chatbot/manual/교양_필수과목.md의 학수번호. 직접 입력해 번호가 없을 때만 과목명으로 비교한다.
const liberalCodes: Record<string, string> = {
  글쓰기: 'BKSA49491', 발표와토론: 'BKSA59471', KUGEP1: 'BKSA53699',
  창의글쓰기: 'BKSA64611', 실용글쓰기: 'BKSA64612', 성찰글쓰기: 'BKSA64613', 미디어글쓰기: 'BKSA64623',
  비판적사고와토론: 'BKSA39798', 공감적소통과발표: 'BKSA64608',
  열린사고와실용적말하기: 'BKSA64609', 협력적사고와토의: 'BKSA64610',
  컴퓨팅적사고: 'BKSA56558', 데이터리터러시: 'BKSA67912', AI리터러시: 'BKSA67913',
  빅데이터의기초: 'BKSA67914', 프로그래밍의기초: 'BKSA67915',
  대학기초생물학: 'BKSA59512', 대학기초화학: 'BKSA58224',
  성신의대학생활지도: 'BZZA62440', 성신의대학생활지도1: 'BKSA58101', 성신의대학생활지도2: 'BKSA58102',
  취업전략수립및역량개발1: 'BKSA59472', 취업전략수립및커리어개발: 'BKSA58116',
}

export function matchesRequiredLiberal(course: { name: string; subjectCode?: string }, name: string) {
  const code = course.subjectCode?.trim().toUpperCase()
  return code ? code === liberalCodes[name] : normalize(course.name) === normalize(name)
}

export function inferAdmissionYear(studentNumber: string) {
  const year = Number(studentNumber.match(/^(20\d{2})/)?.[1])
  return admissionYears.includes(year) ? year : 0
}

export function getGraduationRequirement(department: string, year: number, updates = programFeed): GraduationRequirement | null {
  const rows = updates?.books.find(book => book.year === year)?.rows ?? graduationRequirementData
  const exact = rows.find(
    (item) => item.year === year && normalize(item.department) === normalize(department),
  )
  const candidates = rows.filter((item) => item.year === year && (
    normalizeDepartment(item.department) === normalizeDepartment(department)
    || normalize(item.department) === normalize(department) + '과'
  ))
  const matched = exact ?? (candidates.length === 1 ? candidates[0] : null)
  if (!matched || !matched.graduation) return null

  const breakdown = liberalBreakdown[year] ?? (year > 2026 ? liberalBreakdown[2026] : undefined)
  if (!breakdown) return null
  const name = departmentName(matched.department)
  const nursing = name === '간호학과'
  const medicine = name === '의예과' || name === '의학과'
  // 2026 요람 31쪽의 25(29)** 표기. 영역별 최소 25학점 외에 잔여 4학점도 교양이다.
  const liberal = nursing && year >= 2026 ? matched.graduation - matched.majorTotal : matched.liberal
  if (!liberal) return null
  const culture = medicine ? 5 : year === 2017 ? liberal - 23 : nursing ? (year <= 2019 ? 4 : 3) : year <= 2019 ? 10 : 9
  return {
    ...matched,
    department: name,
    liberal,
    liberalBasic: breakdown.basic + (medicine ? (year >= 2025 ? 2 : 3) : 0),
    liberalAdvanced: breakdown.advanced,
    liberalCulture: culture,
  }
}

export function getLiberalCurriculumAreas(year: number, department: string): LiberalCurriculumArea[] {
  const normalizedDepartment = normalizeDepartment(department)
  const isNursing = normalizedDepartment === normalizeDepartment('간호학과')
  const isMedicine = ['의예과', '의학과'].some((item) => normalizeDepartment(item) === normalizedDepartment)
  const isBioMedicine = ['바이오의약학과', '바이오의약학전공']
    .some((item) => normalizeDepartment(item) === normalizedDepartment)
  const isBioEngineering = normalizeDepartment('바이오생명공학전공') === normalizedDepartment
  const needsScience = year >= 2025
    ? isMedicine
    : year >= 2022
      ? isBioMedicine || isMedicine
      : year === 2021
        ? isBioMedicine
        : year >= 2018
          ? isBioMedicine || isBioEngineering
          : false

  const basicRequired = year === 2017
    ? [
        { label: '글쓰기', alternatives: ['글쓰기'] },
        { label: '컴퓨팅적사고', alternatives: ['컴퓨팅적사고'] },
        { label: 'KUGEP1', alternatives: ['KUGEP1'] },
      ]
    : year <= 2021
      ? [
          { label: '글쓰기', alternatives: ['글쓰기'] },
          { label: '발표와토론', alternatives: ['발표와토론'] },
          { label: 'KUGEP1', alternatives: ['KUGEP1'] },
        ]
      : [
          { label: '글쓰기 영역 택1', alternatives: writingChoices },
          { label: '발표와토론 영역 택1', alternatives: presentationChoices },
          { label: 'KUGEP1', alternatives: ['KUGEP1'] },
          ...(year >= 2025 ? [{ label: 'AI/데이터 영역 택1', alternatives: year === 2025 ? aiDataChoices.slice(0, 4) : aiDataChoices }] : []),
        ]

  if (needsScience) {
    basicRequired.push(
      { label: '대학기초생물학', alternatives: ['대학기초생물학'] },
      { label: '대학기초화학', alternatives: ['대학기초화학'] },
    )
  }

  const cultureRequired: RequiredCourseGroup[] = year <= 2019
    ? [
        { label: '성신의대학생활지도1', alternatives: ['성신의대학생활지도1'] },
        { label: '성신의대학생활지도2', alternatives: ['성신의대학생활지도2'] },
      ]
    : [{ label: '성신의대학생활지도', alternatives: ['성신의대학생활지도'] }]

  if (!isNursing && !(isMedicine && year >= 2022)) {
    cultureRequired.push(year === 2017
      ? { label: '취업전략수립및커리어개발', alternatives: ['취업전략수립및커리어개발'] }
      : { label: '취업전략수립및역량개발1', alternatives: ['취업전략수립및역량개발1'] })
  }

  const basicDescription = year === 2017
    ? '의사소통 3 · 국제화 6 · 인문사고 4 · 과학사고 2'
    : year <= 2021
      ? '의사소통 6 · 국제화 6 · 인문사고 3 · 과학사고 3'
      : year <= 2024
        ? '글쓰기 3 · 발표와토론 3 · 외국어 6 · 인문 3 · 과학 3'
        : '글쓰기 2 · 발표와토론 2 · 외국어 4 · 인문 2 · 과학 2 · AI/데이터 2'

  const cultureDescription = year === 2017
    ? isNursing ? 'KU인성 3' : 'KU인성 3 · 실무소양 6 · 계열핵심 6~9'
    : year <= 2019
      ? isNursing ? '간호학과는 KU소양 면제' : 'KU인성 4 · KU소양 6'
      : year <= 2021
        ? isNursing ? '간호학과는 KU소양 면제' : 'KU인성 3 · KU소양 6'
        : isNursing
          ? '간호학과는 인성 영역 3학점'
          : isMedicine
            ? '의예과 과정에서 인성 3 + 실무 또는 실기 2'
            : 'KU소양 9 (인성 3 + 실무 4 + 실기 2)'

  const basicCriteria = year >= 2025
    ? [
        { label: '글쓰기', minimumCredits: 2, note: '영역 택1' },
        { label: '발표와토론', minimumCredits: 2, note: '영역 택1' },
        { label: '외국어기초', minimumCredits: 4, note: 'KUGEP1 필수' },
        { label: '인문기초', minimumCredits: 2 },
        { label: '과학기초', minimumCredits: 2 },
        { label: 'AI/데이터', minimumCredits: 2, note: '영역 택1' },
      ]
    : year >= 2022
      ? [
          { label: '글쓰기', minimumCredits: 3, note: '영역 택1' },
          { label: '발표와토론', minimumCredits: 3, note: '영역 택1' },
          { label: '외국어기초', minimumCredits: 6, note: 'KUGEP1 필수' },
          { label: '인문기초', minimumCredits: 3 },
          { label: '과학기초', minimumCredits: 3 },
        ]
      : year >= 2018
        ? [
            { label: '의사소통', minimumCredits: 6, note: '글쓰기·발표와토론 필수' },
            { label: '국제화', minimumCredits: 6, note: 'KUGEP1 필수' },
            { label: '인문사고', minimumCredits: 3 },
            { label: '과학사고', minimumCredits: 3 },
          ]
        : [
            { label: '의사소통', minimumCredits: 3, note: '글쓰기 필수' },
            { label: '국제화', minimumCredits: 6, note: 'KUGEP1 필수' },
            { label: '인문사고', minimumCredits: 4 },
            { label: '과학사고', minimumCredits: 2, note: '컴퓨팅적사고 필수' },
          ]

  const advancedCriteria = (year >= 2022
    ? ['글로벌언어', '인간과문화', '인간과사회', '과학과기술', '예술과체육', '융복합']
    : ['인문언어', '사회과학', '과학기술', '예술체육', '융복합'])
    .map((label) => ({ label, minimumCredits: 1 }))

  const cultureCriteria = isNursing && year === 2017
    ? [{ label: 'KU인성', minimumCredits: 3, note: '대학생활지도1·2 포함' }]
    : isNursing && year >= 2022
    ? [{ label: '인성', minimumCredits: 3, note: '실무·실기 면제' }]
    : isNursing && year >= 2018
      ? [{ label: 'KU인성', minimumCredits: year <= 2019 ? 4 : 3, note: 'KU소양 면제' }]
      : isMedicine && year >= 2022
        ? [
            { label: '인성', minimumCredits: 3 },
            { label: '실무 또는 실기', minimumCredits: 2 },
          ]
        : year >= 2022
          ? [
              { label: '인성', minimumCredits: 3, note: '성신의대학생활지도 필수' },
              { label: '실무', minimumCredits: 4, note: '취업전략수립및역량개발1 필수' },
              { label: '실기', minimumCredits: 2 },
            ]
          : year >= 2020
            ? [
                { label: 'KU인성', minimumCredits: 3, note: '나 1 · 나·우리·함께 2' },
                { label: '실무소양', minimumCredits: 4, note: '취업전략수립및역량개발1 필수' },
                { label: '실기소양', minimumCredits: 2 },
              ]
            : year >= 2018
              ? [
                  { label: 'KU인성', minimumCredits: 4, note: '나 2 · 나·우리·함께 2' },
                  { label: '실무소양', minimumCredits: 4, note: '취업전략수립및역량개발1 필수' },
                  { label: '실기소양', minimumCredits: 2 },
                ]
              : [
                  { label: 'KU인성', minimumCredits: 3, note: '대학생활지도1·2 포함' },
                  { label: 'IT활용', minimumCredits: 2 },
                  { label: '직업과창의', minimumCredits: 4 },
                  { label: '계열핵심', minimumCredits: getGraduationRequirement(department, year)?.liberalCulture === 18 ? 9 : 6 },
                ]

  const basicCriteriaWithCourses = basicCriteria.map((criterion) => ({
    ...criterion,
    minimumCredits: isMedicine && criterion.label === '과학기초' ? criterion.minimumCredits * 2 : criterion.minimumCredits,
    requiredGroups: basicRequired.filter((group) => {
      if (criterion.label === '글쓰기') return group.label.includes('글쓰기')
      if (criterion.label === '발표와토론') return group.label.includes('발표와토론')
      if (criterion.label === '의사소통') return group.label.includes('글쓰기') || group.label.includes('발표와토론')
      if (criterion.label === '외국어기초' || criterion.label === '국제화') return group.label === 'KUGEP1'
      if (criterion.label === '과학기초' || criterion.label === '과학사고') {
        return group.label === '컴퓨팅적사고' || group.label.startsWith('대학기초')
      }
      if (criterion.label === 'AI/데이터') return group.label.includes('AI/데이터')
      return false
    }),
  }))
  const cultureCriteriaWithCourses = cultureCriteria.map((criterion) => ({
    ...criterion,
    requiredGroups: cultureRequired.filter((group) => {
      if (criterion.label.includes('인성')) return group.label.includes('성신의대학생활지도')
      if (criterion.label.includes('실무') || criterion.label === '직업과창의') return group.label.startsWith('취업전략')
      return false
    }),
  }))

  return [
    {
      key: 'basic',
      label: '기초교양',
      description: isMedicine ? basicDescription.replace(/과학 (2|3)/, year >= 2025 ? '과학 4' : '과학 6') : basicDescription,
      highlights: ['외국인 학생은 외국인 전용 글쓰기1·2로 대체'],
      criteria: basicCriteriaWithCourses,
    },
    {
      key: 'advanced',
      label: '심화교양',
      description: year <= 2021 ? '5개 영역 중 4개 영역 이상' : '6개 영역 중 4개 영역 이상 (영역당 1학점 이상)',
      highlights: [year <= 2021 ? '5개 영역 중 4개 이상' : '6개 영역 중 4개 이상'],
      criteria: advancedCriteria,
    },
    {
      key: 'culture',
      label: '소양',
      description: cultureDescription,
      highlights: year === 2017 && !isNursing ? ['계열핵심 6~9학점'] : [],
      criteria: cultureCriteriaWithCourses,
    },
  ]
}
