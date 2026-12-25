import { graduationRequirementData, handbookSources, noticesFor, programFeed } from '../src/features/schedule/data/programUpdates.ts'
import { getGraduationRequirement, getLiberalCurriculumAreas } from '../src/features/schedule/constants/graduationRequirements.ts'
import { departmentName } from '../src/features/schedule/utils/academicNames.ts'
import index from './campus-index.json' with { type:'json' }

const compact = s=>s.normalize('NFKC').toLowerCase().replace(/[^가-힣a-z\d]/g,'')
let knownRows, departments
const campus='https://www.kku.ac.kr/cms/FR_CON/index.do?MENU_ID=1320&CONTENTS_NO='
const general = '학교 공통 기준은 정규학기 8회 이상 등록(의과대학 12회), 소속 학과의 졸업논문 등 심사 통과, 외국어인증 등 해당 요건 충족이에요. 편입생은 정규학기 4회 이상(의과대학 8회) 등록 기준이에요.\n논문을 시험·작품 등으로 대체할 수 있는지와 추가 조건은 학과 사무실에 확인하세요. 최종 졸업 여부는 학교 졸업사정에서 결정해요.'

const clarify = (answer='학과와 입학연도를 알려주세요. 예를 들어 “컴퓨터공학과 24학번”처럼 입력하면 해당 연도 요람으로 확인할 수 있어요.')=>({reply:{answer,clarify:answer,bubbles:[answer],sources:[]}})
const page = (title, url, info)=>({kind:'page',title,url,info})
const unavailable = answer=>({reply:{answer,bubbles:[answer],sources:[]}})

function liberalInfo(q,year,dept,rule) {
  const [basic,advanced,culture]=getLiberalCurriculumAreas(year,dept)
  const groups=[...basic.criteria,...culture.criteria].flatMap(c=>c.requiredGroups??[])
  const area=basic.criteria.find(c=>q.includes(compact(c.label)))
  const base=rule ?? graduationRequirementData.find(row=>row.year===year && row.liberal && !/의예과|간호학과|의학과/.test(row.department))
  if (!base) return
  const normal=rule ?? getGraduationRequirement(base.department,year)
  if (area) {
    const courses=(area.requiredGroups??[]).map(g=>g.alternatives.join(' · ')+(g.alternatives.length>1 ? ' 중 택1' : ' 필수'))
    return area.label+' 영역은 '+area.minimumCredits+'학점 이상이에요.\n'+courses.join('\n')
  }
  if (/필수|꼭|반드시|의무/.test(q)) return '필수 교양은 '+groups.map(g=>g.label).join(', ')+'입니다.'
  if (/계열핵심/.test(q) && year===2017 && !dept) return '계열핵심은 학과에 따라 6~9학점입니다.'
  if (/소양|계열핵심|ku인성/.test(q)) {
    const areas=culture.criteria.map(c=>c.label+' 영역 '+c.minimumCredits+'학점'+(c.note ? '('+c.note+')' : ''))
    if (year>=2022) return 'KU소양은 '+areas.join(', ')+'으로 총 '+normal.liberalCulture+'학점을 이수해야 해요.'
    return culture.description+'\n'+areas.join(' · ')
  }
  if (q.includes('심화')) return '심화교양은 '+normal.liberalAdvanced+'학점 이상, '+advanced.description+' 이수해야 해요.'
  if (q.includes('기초')) return '기초교양은 '+normal.liberalBasic+'학점 이상이에요.\n'+basic.description
  return '교양 합계 '+(!dept && year===2017 ? '38~41' : normal.liberal)+'학점 이상이에요. 기초교양 '+normal.liberalBasic+'학점, 심화교양 '+normal.liberalAdvanced+'학점 이상이 필요해요.\n'+culture.description+(dept ? '' : '\n학과별 예외가 있으니 입학 당시 학과도 알려주세요.')
}

function limit(dept) {
  if (!dept) return clarify('한 학기 수강 한도는 소속에 따라 달라요. 학과와 입학연도를 알려주세요.')
  const name=getGraduationRequirement(dept,2026)?.department
  if (!name || /의예과|의학과/.test(name)) return
  const hours = /간호학과|유아교육과/.test(name) ? 19 :
    /경영학과|경제통상|경찰학과|문헌정보|사회복지|신문방송|한국어문화|영어문화|미디어영상|산업전공|ai빅데이터|한국어교육|상담심리|창업경영/i.test(name) ? 17 : 18
  return {records:[page('수강신청 한도와 초과신청', campus+'7&P_TAB_NO=7',name+'의 정규학기 수강신청 한도는 '+hours+'학점입니다. 직전 학기에 현장실습을 제외하고 15학점 이상을 이수하고 평점평균이 3.7 이상이면 최대 3학점 더 신청할 수 있어요. 학사경고를 받으면 다음 학기 한도가 2학점 줄어요.')]}
}

export function academicRecords(question, profile={}) {
  if (knownRows !== graduationRequirementData) {
    knownRows=graduationRequirementData
    departments=[...new Set(knownRows.map(row=>departmentName(row.department)))].sort((a,b)=>b.length-a.length)
  }
  const q=compact(question).replace(/컴공과?/g,'컴퓨터공학과').replace(/복수전공/g,'다전공')
  if (/조기졸업|졸업유예|졸업사정결과|연락처|문의|전화번호|증명서|학위복|등록금|학사경고|계절학|계절수업|초과신청|편입학점/.test(q)) return
  const explicit=departments.find(d=>q.includes(compact(d)))
  // Never substitute the account's department when the question mentions an unknown one.
  if (!explicit && /[가-힣]{2,}학과(?!목)/.test(q.replace(/우리학과|내학과|소속학과/g,'')) && /졸업|전필|전공필수/.test(q)) {
    return clarify('요람에 있는 학과 정식 명칭과 입학연도를 알려주세요.')
  }
  const dept=explicit || profile['학과'] || ''
  if (/수강(신청)?한도|최대(몇)?(수강)?학점|한학기.{0,8}몇학점|수강학점한도/.test(q)) return limit(dept)
  const multiple=/다전공|부전공/.test(q) && /학점/.test(q)
  const liberal=/교양|소양|계열핵심|글쓰기영역|발표와토론영역|ai데이터|과학기초|ku인성/.test(q) && !/이러닝|개설|학수번호/.test(q)
  const required=/전필|전공필수|필수전공/.test(q)
  const noncredit=/졸업/.test(q) && /학점(이?외|말고|빼고|외에|말구|제외)|논문|외국어|추가(요건|조건)|등록학기/.test(q)
  if (!multiple && !required && !noncredit && !/졸업.*(요건|조건|학점|기준)|학점.*졸업|커리큘럼|교육과정표|전공(이수)?학점/.test(q) &&
      !(liberal && /학번|입학|학년도|이수|필수|몇학점|얼마|꼭|ku소양/.test(q))) return
  const cohort=q.match(/(?:20)?(\d\d)(?:학번|학?년도|년에?입학|입학)/)?.[1]
  const year=cohort ? 2000+Number(cohort) : Number(profile['입학연도'])
  const source=handbookSources[year]
  const rule=source && dept ? getGraduationRequirement(dept,year) : null
  const revised=rule && programFeed?.books.find(book=>book.year===year)?.courses[rule.department]
  const detail=revised ? {
    page:source.page, table:'교육과정표 '+[...new Set(revised.map(c=>c.handbookPage))].join(', ')+'쪽',
    required:revised.map(c=>[c.name,c.gradeYear]),certificate:revised.find(c=>c.requiresCertificate)?.name,
  } : rule && index.curriculum[year+'-'+rule.department]
  // A profile is used only for the lookup. Raw profile fields never become model input.
  const label=year+'학년도 '+(rule ? rule.department : '일반 학과')
  const book=info=>page(label+' 학사요람',source.url,label+' 기준\n'+info)
  const guidance=detail?.guidance
  const departmentRecords=()=>[
    page(guidance.title,guidance.url,[guidance.summary,...(guidance.routes??[])].join('\n')),
    ...(guidance.changes ? [page(guidance.changes.title,guidance.changes.url,guidance.changes.items.join('\n'))] : []),
  ]
  if (noncredit) {
    const records=[page('학교 학사안내 · 수료와 졸업',campus+'5&P_TAB_NO=5',general)]
    if (guidance) records.push(...departmentRecords())
    if (rule) records.push(book('요람 학점표 '+(detail?.page??source.page)+'쪽'+(detail?.table ? ', '+detail.table : '')+'은 학점과 교과목 기준입니다. '+
      (detail?.certificate ? detail.certificate+' 자격증 취득·제출 조건도 확인하세요. ' : '')+'위 공통 요건과 학과별 별도 심사 기준을 함께 확인하세요.'))
    return {records}
  }
  if (!year || (!dept && !liberal) || (multiple && !explicit)) return clarify(multiple ? '추가로 이수할 학과와 적용할 학사요람 연도를 알려주세요.' : undefined)
  if (!source || (dept && !rule)) return unavailable('해당 연도와 학과 조합은 보유한 요람에서 찾을 수 없어요. 당시 학과명과 교육과정 연도를 확인해 주세요.')
  if (profile['편입유형'] && !cohort) return unavailable('편입생은 전적대 인정학점과 적용 교육과정이 달라 일반 신입생 요람만으로 판단할 수 없어요. 졸업 이수 현황에서 편입 정보를 먼저 확인하세요.')
  let info, courses
  if (multiple) {
    const minor=q.includes('부전공')
    const role=minor ? 'minor' : 'multiple'
    const change=noticesFor(rule.department,year,role).find(n=>n.topic==='credits')
    if (change?.credits && change.credits<=rule.majorTotal) {
      return {records:[page(change.title,change.url,label+' '+(minor ? '부전공' : '다전공')+' · '+change.summary)]}
    }
    const credits=rule[role]
    if (credits) info=(minor ? '부전공' : '다전공')+'으로 이수할 때 최소 '+credits+'학점입니다.'
  } else if (liberal) {
    info=liberalInfo(q,year,dept,rule)
  } else if (required) {
    const grade=Number(q.match(/([1-6])학년(?!도)/)?.[1])
    courses=detail?.required?.filter(([,level])=>!grade || grade===level).map(([name])=>name)
    info=detail?.review || '전체 전공필수 '+rule.majorRequired+'학점입니다.'
    if (courses?.length) info+='\n'+(grade ? grade+'학년 전필 · ' : '')+courses.join(' · ')+'\n'+(detail.table??'')
    else if (rule.majorRequired && /과목|무슨|뭐/.test(q)) info+='\n과목 목록은 학과의 해당 연도 교육과정표에서 확인하세요.'
    if (detail?.choices) info+='\n'+detail.choices
  } else {
    info='단일전공 졸업에 필요한 총학점은 '+rule.graduation+'학점입니다. 교양 '+rule.liberal+'학점, 전공 '+rule.majorTotal+'학점(전공필수 '+rule.majorRequired+'학점 포함)이 필요해요. 학점 외 졸업 심사도 별도입니다.'
    if (detail?.review) info+='\n'+detail.review
  }
  if (!info) return unavailable('이수 기준을 해당 연도 요람에서 찾을 수 없어요. 학사지원팀에 확인해 주세요.')
  const record=book(info)
  if (liberal && /소양|ku인성/.test(q)) {
    const culture=getLiberalCurriculumAreas(year,dept).find(area=>area.key==='culture')
    record.areas=culture.criteria.map(c=>c.label)
  }
  if (required && /과목|뭐|종류|리스트|목록/.test(q)) record.courses=courses
  return {records:guidance && !multiple && !liberal ? [record,...departmentRecords()] : [record]}
}
