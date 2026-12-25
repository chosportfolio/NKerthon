import { Parser } from 'htmlparser2'
import { articleContent } from '../server/school-notices.mjs'
import { advanced, lifelong } from './program-boards.mjs'

const compact = text => text.normalize('NFKC').replace(/\s+/gu,'').replaceAll('복수전공','다전공')
const rolePattern = /다전공|부전공|다[·.…(/]부\)?전공/
export function articles({department,host,menu,site,seq}, rows) {
  return rows.flatMap(row => {
    if (row.SECRET_YN !== 'N' || row.OPEN_YN !== 'Y' || Number(row.SITE_NO) !== site ||
      Number(row.BOARD_SEQ) !== seq || !/^\d{1,12}$/.test(String(row.BBS_SEQ))) return []
    const date = String(row.WRITE_DATE).replaceAll('.','-')
    const title = String(row.SUBJECT ?? '').replace(/\s+/g,' ').trim().slice(0,240)
    if (!title || /명단|개인정보|@|01\d[- ]?\d{3,4}[- ]?\d{4}/.test(title) ||
      !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date))) return []
    const query = new URLSearchParams({ MENU_ID:menu, SITE_NO:site, BOARD_SEQ:seq, BBS_SEQ:row.BBS_SEQ })
    const url = 'https://'+host+'.kku.ac.kr/cms/FR_CON/BoardView.do?'+query
    const html = String(row.CONTENTS || row.SUB_CONTENTS || '').slice(0,300000)
    const {body,shortened} = articleContent(html)
    return [{department,date,title,url,body,html,shortened,files:Number(row.FILE_CNT) || 0,fileName:row.FILE_ORG_NM}]
  })
}

// 공지 원문 전체나 작성자 정보를 배포하지 않는다. 숫자와 적용 범위가 분명한 문장만 계산에 쓴다.
export function isRelevant({title,body}) {
  const t = compact(title)
  return !/교직다전공|교직과정|Lego|\(LG\)|연합전공|자기설계전공|캠퍼스간다전공만|전공멘토링|공유대학|AI교육과정/i.test(t) &&
    (rolePattern.test(t) || (/졸업|전공필수|이수기준|이수요건|이수구분|전필|교육과정/.test(t) && rolePattern.test(compact(body))))
}

function period(text, primary) {
  const pattern = primary
    ? /(?:20)?(\d\d)(?:학번|학년(?:도)?(?:이후|부터)?입학(?:생|자)?)(이후|부터)?/g
    : /(20\d\d)학년도(?:이후|부터)?(?:다전공[·,/]부전공|다[·.…(/]부\)?전공|다전공|부전공)?(?:이수자)?(?:선발(?:자|생)?|이수기준|이수요건|이수학점)(이후|부터)?/g
  const years = [...text.matchAll(pattern)].map(m => [Number(m[1]) + (primary ? 2000 : 0), !!m[2] || /이후|부터/.test(m[0])])
  if (!years.length || new Set(years.map(m=>m[0])).size !== 1 || /(?:~|부터20|부터\s*~|학년도[12]학기|학번까지|학번이전|학년도이전|학년도까지)/.test(text)) return
  const from = years[0][0]
  if (from < 2017 || from > new Date().getUTCFullYear()+2) return
  return {from, ...(!years.some(m=>m[1]) && {through:from})}
}

function creditNotice(text,role) {
  const scope = period(text,false)
  if (!scope || /[~∼]|예시|예외|단,|종전|변경전|캠퍼스간|면제대상|편입|택\d|중\d+과목|포함하지|포함안|필수가아|제외한|초과|이하|최대/.test(text)) return
  const keyword = role === 'multiple' ? '다전공' : '부전공'
  // 분리된 다전공/부전공 문장을 사용한다. 졸업 총학점이나 개별 과목의 학점은 가져오지 않는다.
  const clauses = text.split(/(?=다전공|부전공)|[.;。\n]/).filter(s => s.startsWith(keyword))
  const values = new Set()
  const codes = new Set()
  const include = new Set()
  for (const clause of clauses) {
    const m = clause.match(/^(?:다전공|부전공)(?:생|자|이수자|선발자)?(?:은|는|의|:)?(?:이수기준|이수요건|이수학점|졸업요건|최저이수학점|필요학점|전공학점)?[:：]?(?:총|최소)?(\d{2})학점(?!미만|이하|을초과)/)
    if (m && !/교양|미만|인정한도|최대|이수시|신청자격|이수한경우|취득시/.test(clause)) values.add(Number(m[1]))
    if (/(?:전필|전공필수)(?:과목)?(?:을|를)?(?:모두|전부)?(?:포함|필수이수|이수필수|이수해야)/.test(clause)) include.add(true)
    if (/전필[·,/]전선구분없이|전선[·,/]전필구분없이|(?:전필|전공필수)(?:과목)?(?:은|는)?면제/.test(clause)) include.add(false)
    if (/(?:필수이수과목|전공필수과목|지정전필|필수과목)[:：]/.test(clause)) {
      for (const [code] of clause.matchAll(/[A-Z]{4}\d{5}/g)) codes.add(code)
    }
  }
  const [credits] = values
  if (values.size > 1 || include.size > 1 || (credits && (credits < 9 || credits > 100)) ||
    (!credits && !include.size && !codes.size) || (codes.size && include.has(false))) return
  const summary = [credits && '최소 '+credits+'학점', include.size && (include.has(true) ? '전필 포함' : '전필 지정 없음'),
    codes.size && '지정 필수 과목 '+codes.size+'개'].filter(Boolean).join(' · ')
  return {role, topic:'credits', ...scope, ...(credits && {credits}), ...(include.size && {includeRequired:include.has(true)}),
    ...(codes.size && {subjects:[...codes]}),summary:(scope.through ? scope.from+'학년도' : scope.from+'학년도부터')+' 선발 기준 · '+summary}
}

export function parseNotices(article) {
  if (!isRelevant(article)) return []
  const {title,url,department,date,body,shortened} = article
  const text = compact(title + '\n' + body)
  const titleKey = compact(title)
  const notes = []
  const add = (role,topic,summary,extra={}) => notes.push({role,topic,summary,...extra})
  const roles = [['multiple','다전공'],['minor','부전공']]
  const joint = /다[·.…(/]부\)?전공/.test(text)
  if (!shortened && !/폐지|취소|잠정|예정안|의견수렴|개정안|미확정/.test(text)) {
    const scope = period(text,true)
    const split = text.match(/전필\(?(\d+)학점\)?[,·/]?전선\(?(\d+)학점\)?\/?전공(\d+)학점/)
    if (scope && split && /의무적으로다전공을이수|다전공이수(?:가)?(?:의무|필수)/.test(text) &&
      Number(split[1])+Number(split[2]) === Number(split[3]) && Number(split[3]) >= 20 && Number(split[3]) <= 100) {
      add('major','primary',scope.from+'학번'+(scope.through ? '' : '부터')+' 정규 다전공 필수 · 전필 '+split[1]+'학점 · 전선 '+split[2]+'학점',
        {...scope,mandatory:{required:Number(split[1]),elective:Number(split[2])}})
    }
    for (const [role,label] of roles) {
      if (!text.includes(label)) continue
      const credit = creditNotice(text,role)
      if (credit) notes.push(credit)
    }
  }
  const exam = /졸업시험/.test(titleKey)
  const thesis = /졸업논문|대체어학/.test(titleKey)
  const project = /졸업작품|졸업전시/.test(titleKey)
  if (exam || thesis || project) {
    const topic = exam ? 'exam' : thesis ? 'thesis' : 'project'
    const point = text.match(/(?:졸업시험(?:에서|평균|은|성적이)?|평균)(\d{2,3})점이상/)
    const parts = []
    if (exam && point && Number(point[1]) <= 100) parts.push('졸업시험 '+point[1]+'점 이상')
    if (exam && /과락/.test(text)) parts.push('과락 기준 확인')
    if (/논문또는(?:논문)?대체어학/.test(text)) parts.push('졸업논문 또는 대체 어학성적 제출')
    if (/다전공학과사무실에도(?:성적표제출필수|필수로제출)/.test(text)) parts.push('다전공 학과에도 제출')
    if (project && /지도교수/.test(text)) parts.push('졸업작품 지도교수 배정 확인')
    const summary = parts.length ? parts.join(' · ') : '공지에서 해당 졸업 시기와 신청 자격, 제출 요건을 확인해 주세요.'
    for (const [role,label] of [['major','원전공'], ...roles]) {
      if (role === 'major' ? !/원전공|주전공|재학생|졸업예정자/.test(text) : !text.includes(label) && !joint) continue
      const exempt = text.includes(label+'제외') || text.includes(label+'생제외') || text.includes(label+'생은응시대상에서제외')
      if (exempt) add(role,topic,'이 공지의 '+(exam ? '졸업시험 응시' : '제출')+' 대상에서 제외돼요.',{exempt:true})
      else add(role,topic,summary)
    }
  }
  if (/부전공교과/.test(text) && /본전공전선/.test(text) && /중복인정불가능/.test(text)) {
    add('major','conversion','부전공 교과를 주전공 전선으로 중복 인정할 수 없어요. 포기 시 이수 구분은 원문을 확인하세요.')
  }
  if (!notes.length && !/포기및변경|신청접수|교직과정|수요조사|선발결과|교환학생|학업포기/.test(titleKey)) {
    for (const [role,label] of roles) {
      if (joint || text.includes(label)) add(role,'review','적용 학번이나 이수 조건을 자동으로 확정할 수 없어 기존 계산을 유지했어요. 원문을 확인하세요.')
    }
  }
  const depts = department === '평생교육학부' ? [...advanced,...lifelong].filter(d=>text.includes(d)) : [department]
  return depts.flatMap(dept => notes.map(n=>({department:dept,date,title,url,...n})))
}

function tableRows(html) {
  const rows = []
  let row,cell
  const parser = new Parser({
    onopentag(tag,attrs) {
      if (tag === 'img' && attrs.alt?.includes('전출')) rows.push(...attrs.alt.split(/\r?\n/).map(t=>[compact(t)]))
      if (tag === 'tr') row = []
      if (row && (tag === 'td' || tag === 'th')) cell = ''
    },
    ontext(t) { if (cell !== undefined) cell += compact(t) },
    onclosetag(tag) {
      if (row && (tag === 'td' || tag === 'th') && cell !== undefined) {row.push(cell);cell=undefined}
      if (row && tag === 'tr') { rows.push(row);row=undefined }
    },
  })
  parser.end(html)
  return rows
}

function departments(label) {
  if (label.includes('디자인대학') || label.includes('자유전공학부')) return []
  return label.replaceAll('첨단산업융합학과',advanced.join(',')).replaceAll('라이프설계융합학과',lifelong.join(','))
    .split(/[,/]/).filter(s=>s).map(s=>{
      if (!/^[\p{L}\d·]+(?:과|전공)$/u.test(s)) throw Error('선발 공지 학과명 확인 필요')
      return s
    })
}

// 교내 전입·전출 표만 읽는다. 캠퍼스 간 다전공 표는 다른 선발 기준이다.
export function parseSelection({title,url,body,html}) {
  const m = compact(title).match(/(20\d\d)학년도([12])학기다[·.(\/]부\)?전공신청/)
  if (!m || Number(m[1]) < 2026) return
  const rows = tableRows(html)
  const restrictions = {inbound:[],outbound:[]}
  const index = rows.findIndex(r=>r.length >= 3 && r.some(s=>s.includes('디자인대학')) && r.some(s=>s.includes('간호학과')))
  if (index >= 0) {
    const header = rows[index]
    for (const [k,offset,name] of [['inbound',1,'전입'],['outbound',2,'전출']]) {
      const cells = rows[index+offset]
      if (!cells?.[0].startsWith(name) || cells.length !== header.length) throw Error('선발 제한 표 확인 필요')
      for (let i=1;i<cells.length;i++) {
        if (!/^(?:불가능|가능)/.test(cells[i])) throw Error('선발 제한 값 확인 필요')
        if (cells[i].startsWith('불가능')) restrictions[k].push(...departments(header[i]))
      }
    }
  } else {
    let key
    for (const [line] of rows) {
      if (line.startsWith('구분항목:전입')) key='inbound'
      else if (line.startsWith('구분항목:전출')) key='outbound'
      else if (key && /:(?:불가능|가능)/.test(line)) {
        const [name,value]=line.split(':')
        if (value.startsWith('불가능')) restrictions[key].push(...departments(name))
      }
    }
  }
  if (!restrictions.inbound.includes('간호학과') || !restrictions.outbound.includes('간호학과') ||
    !/예체능계열로의다.부전공신청은동일계열내/.test(compact(body))) throw Error('전입·전출 표 원문 확인 필요')
  return {year:Number(m[1]),semester:Number(m[2]),title,url,...restrictions,sameField:true}
}
