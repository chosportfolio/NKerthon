import type { RequiredMajorCourse } from '../services/requiredMajorCourses.ts'

// PDF 쪽수. 학칙시행세칙 I 제2조·제30조는 구분별 최저학점을, 두 요람의
// 학사에 관한 안내 > 졸업 > 라)는 지정 과목과 학점 이수를 각각 요구한다.
export const creditRuleUrl = 'https://rule.konkuk.ac.kr/lmxsrv/law/lawFullContent.do?SEQ=410&SEQ_HISTORY=3728'
type Reference = { title: string; url: string }
type Alternative = { original: string; name: string; code: string }
type Guidance = {
  commonIds: string[]; commonCredits: number; departmentCredits: number
  graduationPage: number; title: string; url: string; summary: string; sources: Reference[]
  offered: Record<string,string>
  routes?: { title: string; subjects: [string,string][] }[]
  renamed?: Alternative[]
  substitutes?: Alternative[]
  creditOnly?: Alternative
}

export const bioChangeUrl = 'https://biomedchem.kku.ac.kr/cms/FR_CON/BoardView.do?BBS_SEQ=36479&BOARD_SEQ=1&MENU_ID=230&SITE_NO=19'
export const fashionRules = {
  title:'패션디자인학과 졸업 내규',
  url:'https://fashion.kku.ac.kr/cms/FR_CON/BoardView.do?BBS_SEQ=34904&BOARD_SEQ=3&MENU_ID=160&SITE_NO=34',
  routes:[
    {title:'졸업작품전', subjects:[['BWEA16624','디자인연구'],['BWEA16655','패션스튜디오']]},
    {title:'졸업논문', subjects:[['BWEA66361','패션디자인논문연구'],['BKSA58152','글쓰기심화']]},
  ],
} satisfies Pick<Guidance, 'title' | 'url' | 'routes'>

const notes: Record<string, Guidance> = {
  '2018 에너지소재학전공': {
    commonIds:['NDGA59544','NDGA59546','NDGA59547','NDGA59545'], commonCredits:12, departmentCredits:9,
    graduationPage:285, title:'에너지신소재공학과 이수구분 변경 신청서',
    url:'https://chemistry.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=100&SITE_NO=21&BOARD_SEQ=1&BBS_SEQ=29021',
    summary:'전공 4과목 중 3과목만 선택해도 된다는 조항은 확인되지 않았어요. 성적 확정 후 이수구분을 바꾸려면 서명한 신청서를 학과에 제출하세요. 졸업논문은 별도로 확인하세요.',
    sources:[
      {title:'18학번 이후 졸업논문 안내',url:'https://chemistry.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=100&SITE_NO=21&BOARD_SEQ=1&BBS_SEQ=34111'},
      {title:'취득학점·졸업 상담',url:'https://chemistry.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=100&SITE_NO=21&BOARD_SEQ=1&BBS_SEQ=20739'},
    ],
    offered:{ NDGC59889:'2019-1', NDGC16029:'2019-2', NDGC59780:'2020-1', NDGC15004:'2020-2' },
  },
  '2018 바이오의약학전공': {
    commonIds:['BVHA59521','BVHA59524','BVHA59522','BVHA59523'], commonCredits:12, departmentCredits:9,
    graduationPage:285, title:'바이오의약학과 이수구분 변경 안내',
    url:bioChangeUrl,
    summary:'24학번까지 유기화학및실험1·생화학및실험1·약리학1·생리학1은 전필 변경 신청 대상이에요. 생리학1이 18학번의 생리학을 대체하는지는 학과 확인이 필요해요. 바이오융합기초실험 미이수자는 캡스톤디자인 대체 신청이 가능해요. 졸업시험·논문은 졸업 학기 공지를 확인하세요.',
    substitutes:[
      {original:'BVHA59522',code:'BVHB57946',name:'생리활성물질개발캡스톤디자인'},
      {original:'BVHA59522',code:'BVHB59760',name:'바이오의약품개발캡스톤디자인'},
    ],
    creditOnly:{original:'BVHB15928',code:'BVHB52447',name:'생리학1'},
    sources:[
      {title:'18학번 학부 공통 대체과목',url:'https://biomedchem.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=230&SITE_NO=19&BOARD_SEQ=1&BBS_SEQ=20678'},
      {title:'2026년 약리학1 공유대학 대체 절차',url:'https://biomedchem.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=230&SITE_NO=19&BOARD_SEQ=1&BBS_SEQ=36469'},
      {title:'학점과 중복과목 확인',url:'https://biomedchem.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=230&SITE_NO=19&BOARD_SEQ=1&BBS_SEQ=32851'},
      {title:'2026년 2학기 졸업시험 선택자 안내',url:'https://biomedchem.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=230&SITE_NO=19&BOARD_SEQ=1&BBS_SEQ=36472'},
      {title:'2026년 2학기 졸업논문 선택자 안내',url:'https://biomedchem.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=230&SITE_NO=19&BOARD_SEQ=1&BBS_SEQ=36480'},
    ],
    offered:{ BVHB14687:'2019-1', BVHB16028:'2019-1', BVHB50301:'2020-1', BVHB15928:'2020-1' },
  },
  '2020 패션디자인전공': {
    commonIds:['BWAA58115'], commonCredits:2, departmentCredits:0, graduationPage:293, ...fashionRules,
    summary:'최저학점표에는 대학 공통 2학점만 있어요. 학과 전필 4과목의 면제 공지는 확인되지 않았어요. 2024년 3월 개정 내규상 작품전 또는 논문 경로가 있고, 논문은 전년도 1학기 선발과 심사가 필요해요. 적용 내규를 학과에 확인하세요.',
    renamed:[
      {original:'BWEA53617',code:'BWEA63564',name:'패션트렌드분석실습'},
      {original:'BWEA57736',code:'BWEA56033',name:'직물디자인워크샵'},
      {original:'BWEA57736',code:'BWEA65450',name:'니트디자인연구'},
    ],
    sources:[
      {title:'과목명 변경·중복수강 안내',url:'https://fashion.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=160&SITE_NO=34&BOARD_SEQ=3&BBS_SEQ=28995'},
      {title:'2021년 9월 개정 졸업 내규',url:'https://fashion.kku.ac.kr/cms/FR_CON/BoardView.do?MENU_ID=160&SITE_NO=34&BOARD_SEQ=3&BBS_SEQ=22914'},
    ],
    offered:{ BWEA53617:'2020-1', BWEA57736:'2020-1', BWEA56034:'2020-2', BWEA08781:'2020-2' },
  },
}

export function guidanceFor(year: number, department: string): Guidance | undefined {
  return notes[year + ' ' + department]
}

// 숫자만 같은 다른 표, 일부 과목이 빠진 표, 개설자료만 있는 경우에는 적용하지 않는다.
export function checkedGuidance(
  year: number, department: string, minimum: number, courses: RequiredMajorCourse[],
) {
  const note = guidanceFor(year, department)
  if (!note || minimum !== note.commonCredits + note.departmentCredits) return
  const expected = new Set([...note.commonIds, ...Object.keys(note.offered)])
  if (courses.length !== expected.size) return
  for (const course of courses) {
    if (!course.handbookPage || course.choice || !expected.delete(course.id)) return
    const credits = note.commonIds.includes(course.id) ? note.commonCredits / note.commonIds.length : 3
    if (course.credits !== credits) return
  }
  return note
}
