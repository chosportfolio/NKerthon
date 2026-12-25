import { readFileSync, appendFileSync } from 'node:fs'
import { validProgramFeed } from '../src/features/schedule/data/programUpdates.ts'
const raw = readFileSync('tmp/program-updates.json','utf8')
const data = JSON.parse(raw)
if (Buffer.byteLength(raw) > 1500000 || !validProgramFeed(data) || Date.now()-data.checkedAt > 3600000) {
  throw Error('갱신 데이터 검증 실패')
}
if (process.env.PROGRAM_WEEKLY==='true' && data.weekly?.checkedAt!==data.checkedAt) throw Error('주간 원문 점검 누락')
const summary = [
  '### 졸업 및 다전공·부전공 기준 갱신',
  ...(data.weekly ? [
    '주간 원문 점검 '+new Date(data.weekly.checkedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST',
    '추가 게시판 '+data.weekly.boardPages+'페이지, 학과 안내 '+data.weekly.departmentPages+'곳, 추가 공지 '+data.weekly.archivePosts+'건',
    '이미지·스캔 '+data.weekly.scanned+'건 중 두 판독 일치 '+data.weekly.agreed+'건, 판독 보류 '+data.weekly.held+'건',
    '점검 중 새로 반영한 학번별 규칙 '+data.weekly.applied+'건',
    ...(data.weekly.reviewUrls ? [
      '첨부·본문 보완 점검 대상 '+data.weekly.reviewUrls.length+'건',
      ...data.weekly.reviewUrls.slice(0,150).map(url=>'- [공개 자료 대조]('+url+')'),
    ] : []),
  ] : []),
  ...(data.academic ? [
    '입학연도·학과 '+Object.values(data.academic.coverage).reduce((a,b)=>a+b,0)+'개 조합, 의과대학 규정 '+data.academic.medicine,
    '명칭변경 '+(data.academic.workbook?.rows.length ?? 0)+'건, 추적 자료 '+data.academic.sources.length+'건',
    '학번별 규칙 '+data.academic.sources.flatMap(s=>s.rules).filter(r=>r.value.kind!=='review').length+'건',
    ...data.academic.sources.filter(s=>s.review).slice(0,50).map(s=>'- [원문 대조 필요 · '+s.date+']('+s.url+')'),
  ] : []),
  ...(data.cohorts ? [
    '규정 판본 '+Object.entries(data.cohorts.revisions).map(([s,r])=>s+' / '+r).join(', '),
    ...data.cohorts.entries.map(c=>'- '+c.year+' '+c.department+' · '+
      (c.status==='pending' ? '확인 필요' : '['+(c.status==='applied'?'자동 반영':'원문 검토')+']('+c.url+')')),
  ] : []),
  '내장본과 다른 요람 '+data.books.length+'건, 선발 기준 '+data.selections.length+'개 학기, 학과별 안내 '+data.notices.length+'건',
  '원문 확인이 필요한 안내 '+data.notices.filter(n=>n.topic==='review').length+'건',
  ...data.problems.map(name=>'- 직전 자료 유지 · '+name),
].join('\n')+'\n'
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary)
if (data.problems.length) console.warn('::warning::일부 게시판은 기존 규칙을 유지합니다. 작업 요약을 확인하세요.')
console.log(summary)
