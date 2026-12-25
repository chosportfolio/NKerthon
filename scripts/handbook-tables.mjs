import { departmentName } from '../src/features/schedule/utils/academicNames.ts'

export function parseHandbooks(raw) {
  const rows = []
  const sources = {}
  function add(year, department, liberal, majorRequired, majorElective, graduation, multiple = null, minor = null) {
    const majorTotal = majorRequired + majorElective
    if (!liberal || !graduation || !majorTotal || majorTotal + liberal > graduation
      || [multiple, minor].some(n => n !== null && (!Number.isInteger(n) || n <= 0 || n > majorTotal))
      || rows.some(r => r.year === year && r.department === department)) {
      throw Error('학점표 확인 필요 ' + year + ' ' + department)
    }
    rows.push({ year, department, liberal, majorRequired, majorElective, majorTotal, graduation, multiple, minor })
  }
  for (const { id, text, url, metadata } of raw) {
    if (!id.endsWith('-credits')) continue
    const { year, pages } = metadata
    sources[year] = { page: pages[0], url }
    const info = raw.find(d => d.metadata.year === year && d.metadata.dept === '학사 안내').text.replace(/\s/g, '')
    const pageOf = match => Number(match && [...info.slice(0, match.index).matchAll(/\[요람(\d+)쪽\]/g)].at(-1)?.[1])
    const majorCourses = year < 2021
      ? info.match(/교양과정과전공과정은모든학생이공통적으로이수하여야/)
      : info.match(/전공필수,전공선택과목소정의지정된과목과학점을모두이수하여야한다/)
    if (!pageOf(majorCourses)) throw Error(year + ' 주전공 과목 이수 기준 확인 필요')
    sources[year].majorCoursesPage = pageOf(majorCourses)
    const english = raw.find(d => d.metadata.year === year && d.metadata.dept === '영어문화학과')?.text.replace(/\s/g, '')
    const mandatory = english?.indexOf('영어문화학과는의무적으로다전공을이수하여야한다') ?? -1
    if (mandatory >= 0) {
      sources[year].englishMultiplePage = Number([...english.slice(0, mandatory).matchAll(/\[요람(\d+)쪽\]/g)].at(-1)?.[1])
    }
    if (year === 2026 && !sources[year].englishMultiplePage) throw Error('영어문화학과 다전공 의무 조항 확인 필요')
    // 학점표의 다전공 열은 다른 학과에서 들어오는 학생용이다. 원전공 기준은 학사 안내에서 읽는다.
    let commonMinor = null
    if (year < 2021) {
      if (!/다전공(?:학생)?\((?:전공)?필수포함\)/.test(text.replace(/\s/g, ''))) {
        throw Error(year + ' 다전공 전필 포함 여부 확인 필요')
      }
      sources[year].multipleIncludesRequired = true
    } else {
      const sameCourse = info.match(/교과목명이같거나학수번호가동일한경우혹은교육과정상동일과목으로등록된교과목은동일과목으로간주함/)
      if (!pageOf(sameCourse)) throw Error(year + ' 동일과목 기준 확인 필요')
      sources[year].sameCoursePage = pageOf(sameCourse)
      if (!info.includes('원전공과다전공의졸업요건을모두반드시충족') || !info.includes('주전공과부전공의졸업요건을모두반드시충족')) {
        throw Error(year + ' 다전공·부전공 이수 시 주전공 졸업요건 확인 필요')
      }
      const multiple = info.match(/다전공이수자로선발된연도의요람상교육과정나\)원전공의전공과목\(전선,전필\)중(\d+)학점\(사범대(\d+)학점\)이상/)
      const minor = info.match(/부전공이수자로선발된연도의요람상교육과정나\)주전공의전공과목\(전선,전필\)이수학점:부전공선발전과동일다\)부전공학과\(전공\)의전공과목\(전필,전선\)중총(\d+)학점이상이수/)
      if (!pageOf(multiple) || !pageOf(minor)) throw Error(year + ' 다전공·부전공 원전공 기준 확인 필요')
      for (const entry of [multiple, minor]) {
        const instructions = info.slice(entry.index, entry.index + 210)
        if (!instructions.includes('해당학과의별도지침이없는경우전선,전필구분없이이수가능')) {
          throw Error(year + ' 다전공·부전공 전필 구분 기준 확인 필요')
        }
      }
      sources[year].primary = {
        credits: Number(multiple[1]), educationCredits: Number(multiple[2]),
        multiplePage: pageOf(multiple), minorPage: pageOf(minor),
      }
      if (year < 2025) commonMinor = Number(minor[1])
    }
    for (const line of text.split('\n')) {
      const match = line.trim().match(/^([가-힣·･A-Za-z ]+(?:과|전공))\s+([\d() *\s-]+)$/)
      if (!match || match[1] === '의예과' || match[1] === '의학과') continue
      const department = departmentName(match[1].replace(/\s/g,'').replace('･','·').replace(/^.*?학부/, ''))
      const cols = match[2].split(/\s+/).map(v => v === '-' ? 0 : Number(v.match(/\((\d+)\)\*\*/)?.[1] ?? v))
      const count = year < 2025 ? 6 : 7
      if (year >= 2021 && cols.length === count - 1 && cols[1] === cols[2]) cols.splice(1, 0, 0)
      if (cols.length !== count || cols.some(n => !Number.isInteger(n))) throw Error(year + ' ' + line)
      const [liberal, a, b, c] = cols
      if (year >= 2021 && a + b !== c) throw Error(year + ' ' + line)
      // '-'는 0학점으로 충족되는 과정이 아니다. 표에 다전공 기준도 없는 학과에는 공통값을 적용하지 않는다.
      const multiple = cols[4] || null
      const minor = year >= 2025 ? cols[5] || null : multiple ? commonMinor : null
      add(year, department, liberal, year <= 2020 ? a + b : a, year <= 2020 ? c : b, cols.at(-1), multiple, minor)
    }
    // 2017년 504쪽은 같은 표의 다음 쪽이다. 식품생명과학전공은 학부 공통만 전필이다.
    if (year === 2017) {
      const page = raw.find(d => d.metadata.year === year && d.metadata.dept === '학사 안내').text.split('[요람 504쪽]')[1]?.split('2. 교양')[0].replace(/\s/g, '')
      for (const [name, liberal, common, major, elective, graduation] of [
        ['생활체육학전공',38,12,18,36,132], ['골프지도전공',38,12,14,40,132],
        ['의생명화학전공',41,15,24,27,132], ['생명공학전공',41,15,33,18,132],
        ['식품생명과학전공',41,15,0,51,132], ['간호학과',26,0,103,10,140],
      ]) {
        if (!page?.includes(name + liberal + (common || '') + (major || '') + elective + (common ? '40' : '-') + graduation)) throw Error(name)
        add(year, name, liberal, common + major, elective, graduation, common ? 40 : null)
      }
    }
    // 두 과정에 걸친 병합 셀을 읽는다. 의예과와 의학과를 각각 더해 입학연도별 6년 총계를 확인한다.
    if (year >= 2022) {
      const combined = text.match(/의예과\s+(\d+)(?:\((\d+)\)\*\*)?\s+(\d+)\s+[-0]\s+\d+\s+-[\s-]+(\d+)\s*의학과\s+-\s+(\d+)\s+[-0]\s+\d+/)
      if (!combined) throw Error(year + ' 의과대학 병합 셀 확인 필요')
      const liberal = Number(combined[2] ?? combined[1])
      const pre = Number(combined[3]), total = Number(combined[4]), clinical = Number(combined[5])
      if (liberal + pre + clinical !== total) throw Error(year + ' 의과대학 합계 확인 필요')
      sources[year].medicine = { pre, clinical }
      for (const name of ['의예과', '의학과']) add(year, name, liberal, pre + clinical, 0, total)
    }
  }
  return {rows, sources}
}
