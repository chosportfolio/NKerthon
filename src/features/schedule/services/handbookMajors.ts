import type { RequiredMajorCourse, RequiredMajorIndex } from './requiredMajorCourses.ts'
import { normalizeDepartment, normalizeName } from '../utils/academicNames.ts'
import { graduationRequirementData } from '../data/graduationRequirementData.ts'
import { checkedGuidance } from '../constants/departmentGuidance.ts'

// 요람은 한 쪽에 여러 전공과 학부 공통과목을 나란히 싣는다. 추출된 문서 제목 대신
// 해당 연도 교육과정의 학수번호로 소속을 구분하고, 뒤쪽의 연계전공·대학원은 제외한다.
const lastPage: Record<number, number> = {
  2017: 578, 2018: 599, 2019: 617, 2020: 591, 2021: 393,
  2022: 410, 2023: 416, 2024: 127, 2025: 134, 2026: 138,
}
const businessCommon = 'NBCA52465 NBCA52464 NBCA12952 NBCA12963 NBCA13193 NBCA13306 '
const medical = 'BUAA BUBA BUCA'
function curriculum(year: number): Record<string, string> {
  if (year === 2017) return {
    신문방송학전공: 'NAHA NABA', 다이나믹미디어전공: 'NAHA NACA', 동화미디어콘텐츠전공: 'NAGA NADA',
    한국어문콘텐츠전공: 'NAGA NAGB', 영어문화학전공: 'NAGA',
    패션디자인전공: 'BWJA BWEA', 뷰티디자인전공: 'BWJA BWGA', 산업디자인전공: 'BWJA BWCC',
    시각광고디자인전공: 'BWJA', 영상디자인전공: 'BWJA BWIC', 실내디자인전공: 'BWJA BWDA',
    도자디자인전공: 'BWKA BWBA', 금속디자인전공: 'BWKA BWBB', 회화전공: 'BWKA BWFA',
    경영학전공: businessCommon + 'NBCA09271 NBCA13288 NBCA57563 NBCA13231 NBCA39188 NBCA13286',
    경제학전공: businessCommon + 'NBCA13158 NBCA13174', 관세물류전공: 'NBDC',
    경찰학과: 'NCBA', 행정학전공: 'NCCA NCCB', 사회복지학전공: 'NCCA NCCB13006 NCCC',
    문헌정보학과: 'NCDA', 유아교육과: 'NCEA', 나노전자기계공학전공: 'NDFA NDCA',
    의학공학전공: 'NDFA BVBA', 컴퓨터공학전공: 'NDFA NDDA', 생활체육학전공: 'NDEA NDEB',
    골프지도전공: 'NDEA NDEC', 의생명화학전공: 'BVHA BVGA', 생명공학전공: 'BVHA BVFA',
    식품생명과학전공: 'BVHA', 간호학과: 'BVAA BVCA',
  }
  if (year <= 2020) {
    const common = (code: string) => year === 2018 ? code + ' ' : ''
    return {
      패션디자인전공: common('BWJA') + 'BWAA' + (year === 2020 ? ' BWEA' : ''),
      산업디자인전공: common('BWJA') + 'BWAA BWCC', 실내디자인전공: common('BWJA') + 'BWAA BWDA',
      시각영상디자인전공: common('BWLA') + 'BWAA BWLB', 미디어콘텐츠전공: common('BWLA') + 'BWAA BWLC',
      조형예술학과: 'BWAA BWLD', 경영학전공: 'BRIQ', 경제통상학전공: 'BRIQ',
      경찰학과: 'BRIU', 문헌정보학과: 'BRIV', 유아교육과: 'BRIW', 신문방송학전공: 'BRIM BRIN',
      '동화·한국어문화전공': 'BRIM BRIO', 영어문화학전공: 'BRIM',
      기계전자전공: common('NDFA') + 'NDGD', 소프트웨어전공: common('NDFA') + 'NDGE',
      의학공학전공: common('NDFA') + 'BVBA', 녹색환경시스템전공: 'NDGA NDGB',
      에너지소재학전공: common('NDGA') + 'NDGC', 간호학과: 'BVHG', 사회복지학과: 'BVHH',
      바이오의약학전공: common('BVHA') + 'BVHB', 바이오생명공학전공: common('BVHA') + 'BVHC',
      식품학전공: 'BVHA', 뷰티화장품전공: common('BVHA') + 'BVHE',
      스포츠건강학전공: 'BVHI', 골프산업전공: common('BVHI') + 'BVHK',
    }
  }
  return {
    산업디자인학과: 'BWAA BWCC', 실내디자인학과: 'BWAA BWDA', 패션디자인학과: 'BWAA BWEA',
    시각영상디자인학과: 'BWAA BWLB', 미디어콘텐츠학과: 'BWAA BWLC', 조형예술학과: 'BWAA',
    경영학과: 'BRIR', 경제통상학과: 'BRIS', 경찰학과: 'BRIU', 소방방재융합학과: 'BRIB',
    문헌정보학과: 'BRIV', 유아교육과: 'BRIW', 사회복지학과: 'BVHH', 신문방송학과: 'BRIN',
    '동화·한국어문화학과': 'BRIO', 영어문화학과: 'BRIP', 메카트로닉스공학과: 'NDGD NDDB',
    컴퓨터공학과: 'NDGE', 바이오메디컬공학과: 'BVBA', 녹색기술융합학과: 'NDGB',
    응용화학과: 'NDGC', 에너지신소재공학과: 'NDGC', 간호학과: 'BVHG BVCA',
    바이오의약학과: 'BVHB', 생명공학과: 'BVHC', 골프산업학과: 'BVHK',
    의예과: medical, 의학과: medical, 이차전지전공: 'BVEK', 빅데이터전공: 'BVEL',
    다문화언어소통전공: 'BVEN', '다문화·한국어교육전공': 'BVEN', 사회복지상담전공: 'BVEO',
    사회복지상담심리전공: 'BVEO', 상담심리전공: 'BVFF', 창업경영전공: 'BVEP',
    배터리반도체융합산업전공: 'BVFD', AI빅데이터전공: 'BVFK',
  }
}

// 선택 이수 각주에 명시된 과목만 포함한다. 간호학과의 전선 선택군은 전필 학점에 더하지 않는다.
function selections(year: number, department: string) {
  const choices: { ids: string[]; rule: NonNullable<RequiredMajorCourse['choice']> }[] = []
  function add(label: string, count: number, ids: string, elective = false) {
    choices.push({ ids: ids.split(' '), rule: { label, count, elective } })
  }
  if (year >= 2018 && year <= 2022 && ['경영학전공', '경영학과'].includes(department)) {
    add('경영학 전필', 4, 'BRIR57563 BRIR09271 BRIR13288 BRIR13306 BRIR13231 BRIR39188 BRIR13286')
  }
  if ([2019, 2020].includes(year) && ['기계전자전공', '소프트웨어전공', '의학공학전공'].includes(department)) {
    add('ICT 학부 공통', 2, 'NDFA57957 NDFA15312 NDFA11989')
  }
  if (department === '생명공학과' && year >= 2021 && year <= 2023) {
    if (year < 2023) add('생명공학 전필', 2, 'BVHC48022 BVHC48023 BVHC63445 BVHC63446')
    add('생명공학 1학점 과목', 1, 'BVHC63444 BVHC53650')
  }
  if (department === '간호학과' && [2018, 2019].includes(year)) {
    add('간호학 전선 1', 1, 'BVHF59514 BVHG49171', true)
    add('간호학 전선 2', 1, 'BVHF59513 BVHG52459 BVHG52460', true)
    add('간호학 전선 3', 1, 'BVHG15966 BVHG56742 BVHG52733 BVHG59515', true)
    if (year === 2018) add('간호학 전선 4', 1, 'BVHG15979 BVHG15996', true)
  }
  return choices
}

const rowPattern = /(?:(\d)\s*-\s*[\d, ]+\s*)?(전필|전선)\s*([A-Z]{2}\s?[A-Z]{2}\s?\d{3}\s?\d{2})\s*((?:(?!전선|전필|\[요람)[\s\S]){1,48}?)\s*(12(?=\s*\(12\))|\d)\s*\([\d.]+\)/g
type Row = { id: string; name: string; gradeYear: number; credits: number; handbookPage: number; required: boolean; certificate: boolean }

function readRows(jsonLines: string) {
  const tables = new Map<number, Map<string, Row>>()
  for (const line of jsonLines.split('\n')) {
    if (!line.trim()) continue
    const doc = JSON.parse(line)
    if (!/^yoram-\d{4}-\d+$/.test(doc.id)) continue
    const { dept, year, pages } = doc.metadata
    if (!pages?.[0] || !dept || dept === '학사 안내' || /※\s*전필\s*\d+과목\s*선택/.test(doc.text)) continue
    const rows = tables.get(year) ?? new Map<string, Row>()
    tables.set(year, rows)
    const parts = doc.text.split(/\[요람 (\d+)쪽\]/)
    for (let i = 0; i < parts.length; i += 2) {
      const handbookPage = i ? Number(parts[i - 1]) : pages[0]
      if (handbookPage > lastPage[year]) continue
      for (const match of parts[i].matchAll(rowPattern)) {
        const id = match[3].replace(/\s/g, '')
        const required = match[2] === '전필'
        if (rows.has(id) && (!required || rows.get(id)?.required)) continue
        rows.set(id, {
          id, required, handbookPage, name: match[4].replace(/\s+/g, ''),
          credits: Number(match[5]), gradeYear: Number(match[1]) || 0,
          certificate: id === 'BWAA58115' && doc.text.includes('자격증'),
        })
      }
    }
  }
  return tables
}

export function applyHandbookMajors(index: RequiredMajorIndex, jsonLines: string,
  records: readonly { year: number; department: string; majorRequired: number }[] = graduationRequirementData) {
  const tables = readRows(jsonLines)
  for (const { year, department, majorRequired } of records) {
    const rows = tables.get(year)
    const codes = curriculum(year)[department]?.split(' ')
    if (!rows || !majorRequired || !codes) continue
    const choices = selections(year, department)
    const key = normalizeDepartment(department)
    const catalog = index[key]?.[year] ?? []
    const courses: RequiredMajorCourse[] = []
    let credits = 0
    for (const { id, name, gradeYear, handbookPage, required, certificate, credits: amount } of rows.values()) {
      const choice = choices.find(({ ids }) => ids.includes(id))?.rule
      if (!choice && !(required && codes.some((code) => id.startsWith(code)))) continue
      if (!choice) credits += amount
      const offering = catalog.find((course) => course.id === id)
      courses.push({
        id, name: offering && normalizeName(offering.name) === normalizeName(name) ? offering.name : name,
        gradeYear: gradeYear || offering?.gradeYear || 0, offeredTerms: offering?.offeredTerms ?? [],
        handbookPage, credits: amount, ...(certificate && { requiresCertificate: true }), ...(choice && { choice }),
      })
    }
    if (choices.some(({ ids }) => ids.some((id) => !rows.has(id)))) continue
    for (const { ids, rule } of choices) {
      if (!rule.elective) credits += rule.count * rows.get(ids[0])!.credits
    }
    if (credits !== majorRequired) {
      const note = checkedGuidance(year, department, majorRequired, courses)
      if (!note) continue
      courses[0].reviewNote = '전필 최저 ' + majorRequired + '학점(공통 ' + note.commonCredits + '학점'
        + (note.departmentCredits ? ' + 학과 ' + note.departmentCredits + '학점' : '') + ')과 교육과정표 지정 '
        + courses.length + '과목(' + credits + '학점)을 따로 확인해요. 요람 PDF ' + note.graduationPage + '쪽 졸업 기준을 적용했어요.'
    }
    const years = index[key] ??= {}
    years[year] = courses.sort((a, b) => a.handbookPage! - b.handbookPage! || a.gradeYear - b.gradeYear)
  }
}
