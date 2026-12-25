import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateGpa, getEarnedCourses, summarizeGrades } from '../src/features/schedule/utils/earnedCredits.ts'
import { additionalMajorProgress, auditGraduation, primaryCreditText } from '../src/features/schedule/services/graduationAudit.ts'
import { getGraduationRequirement } from '../src/features/schedule/constants/graduationRequirements.ts'

const rule = getGraduationRequirement('컴퓨터공학과', 2026)
const transfer = { kind:'일반편입', total:66, required:0, elective:0, designated:'' }
const first = { id:'1', category:'major', name:'자료 구조', detail:'전선', term:'2025-1', credits:3, grade:'A0', subjectCode:'CS01' }
const second = { ...first,id:'2',term:'2026-1',name:'자료구조',grade:'B+',subjectCode:' cs01 ' }

test('과목명이 비어 있으면 평점과 졸업 학점에서 제외하고 이름을 채운 뒤에만 반영한다',()=>{
  const rows=[{...first,grade:'A+'},{...first,id:'blank',name:' \u200b ',subjectCode:undefined}]
  assert.equal(calculateGpa(rows),'4.50')
  assert.equal(calculateGpa(rows,true),'4.50')
  assert.equal(getEarnedCourses(rows).credits,3)
  assert.equal(rule.graduation-auditGraduation(rows,rule,[]).totalCredits,129)
  rows[1].name='알고리즘'
  assert.equal(calculateGpa(rows),'4.25')
  assert.equal(getEarnedCourses(rows).credits,6)
})

test('편입 교양 전체 인정은 66학점에 중복 합산되지 않고 전공은 별도 확인한다', () => {
  const audit = auditGraduation([],rule,[],transfer)
  assert.equal(rule.graduation-audit.totalCredits,66)
  assert.equal(audit.majorTotal,0)
  assert.equal(audit.majorTarget,66)
  assert.deepEqual(audit.areas,[])
  assert.equal(audit.allReady,false)
  const next = auditGraduation([first,second],rule,[],{...transfer,required:6,elective:9})
  assert.equal(next.totalCredits,69)
  assert.equal(next.majorTotal,18)
  assert.equal(next.majorRequired,6)
  assert.equal(next.majorElective,12)
  assert.equal(calculateGpa([first,second]),'4.00')
  assert.equal(auditGraduation([],rule,[]).totalCredits,0)
})

test('재수강은 최고 등급만 반영하고 순서, 학수번호 대소문자, 수동 입력 공백에 무관하다', () => {
  for (const rows of [[first,second],[second,first],[first,{...second,subjectCode:undefined}],
    [{...first,subjectCode:''},{...second,subjectCode:''}]]) {
    assert.equal(calculateGpa(rows),'4.00')
    assert.equal(calculateGpa(rows,true),'4.00')
    assert.equal(getEarnedCourses(rows).credits,3)
    assert.equal(getEarnedCourses(rows).excluded.size,1)
  }
  assert.equal(calculateGpa([first,{...second,grade:'A+'}]),'4.50')
  assert.equal(getEarnedCourses([first,{...second,subjectCode:'CS02'}]).credits,6)
  assert.equal(calculateGpa([first,second,{...second,subjectCode:'CS02',grade:'F'}]),'2.00')
  assert.equal(getEarnedCourses([{...first,grade:'F'},{...second,grade:'P'}]).credits,3)
  assert.equal(getEarnedCourses([{...first,grade:'F'},{...second,grade:undefined}]).credits,0)
  assert.equal(calculateGpa([first,{...second,grade:'P'}]),'4.00')
  assert.equal(getEarnedCourses([first,{...second,grade:'A0'}]).counted[0].id,'2')
})

test('개설자료만 있을 때는 이수 구분을 유지하고 요람에서 확인된 전필은 학번 기준으로 계산한다', () => {
  const course = {id:'CS01',name:'자료구조'}
  const reference = auditGraduation([first], rule, [course])
  assert.deepEqual([reference.completedCount, reference.majorRequired, reference.majorElective], [0, 0, 3])
  const confirmed = auditGraduation([first], rule, [{ ...course, handbookPage: 90 }])
  assert.deepEqual([confirmed.completedCount, confirmed.majorRequired, confirmed.majorElective], [1, 3, 0])
})

test('다전공과 부전공의 평점·취득 학점은 구분별로 계산하고 전체에 한 번만 반영한다', () => {
  const course = (name, category, credits, grade, detail = '전선') =>
    ({ name, category, credits, grade, detail, term: '2026-1' })
  const rows = [
    first,
    course('회계원리', 'multiple', 3, 'A+', '전필'),
    course('마케팅', 'multiple', 1, 'B+'),
    course('창업실습', 'multiple', 2, 'P'),
    course('디자인', 'minor', 2, 'A0'),
    course('디자인사', 'minor', 2, 'F', '전필'),
    course('스케치', 'minor', 3, undefined),
    course('글쓰기', 'liberal', 1, 'C0', '기초'),
  ]
  const result = summarizeGrades(rows)
  assert.equal(result.credits, 12)
  assert.equal(result.gpa, '3.25')
  assert.equal(result.majorGpa, '4.00')
  assert.deepEqual(result.additionalMajors, [
    { category: 'multiple', credits: 6, required: 3, elective: 3, gpa: '4.25' },
    { category: 'minor', credits: 2, required: 0, elective: 2, gpa: '2.00' },
  ])
  const audit = auditGraduation(rows, rule, [{ id: 'AC01', name: '회계원리' }], transfer)
  assert.deepEqual(audit.additionalMajors, result.additionalMajors)
  assert.equal(audit.totalCredits, 78)
  assert.equal(audit.majorTotal, 3)
  assert.equal(audit.majorRequired, 0)
  assert.equal(audit.completedCount, 0)
  assert.equal(audit.liberalTotal, 1)
})

test('다전공·부전공은 각 선발 연도의 학과별 기준에서 해당 구분의 취득 학점만 뺀다', () => {
  const choices = {
    multiple: { year: 2025, department: '경영학과' },
    minor: { year: 2024, department: '산업디자인학과' },
  }
  const rows = [
    first, { ...second, category: 'multiple', grade: 'A+' },
    { ...first, subjectCode: 'AC01', category: 'multiple', detail: '전필', grade: 'P', credits: 1 },
    { ...first, subjectCode: 'AR01', category: 'minor', credits: 2 },
    { ...first, subjectCode: 'AR02', category: 'minor', grade: 'F' },
    { ...first, subjectCode: 'AR03', category: 'minor', grade: undefined },
  ]
  const summary = auditGraduation(rows, rule, [], transfer)
  assert.equal(summary.totalCredits, 72)
  assert.equal(summary.majorTotal, 0)
  const progress = programs => additionalMajorProgress(summary.additionalMajors, programs)
    .map(m => [m.credits, m.target, m.remaining])
  assert.deepEqual(progress(choices), [[4, 45, 41], [2, 24, 22]])
  assert.deepEqual(progress({ ...choices, multiple: { year: 2024, department: '창업경영전공' } }),
    [[4, 40, 36], [2, 24, 22]])
  assert.deepEqual(progress({ minor: choices.minor }), [[4, null, null], [2, 24, 22]])
  assert.deepEqual(progress({ multiple: {year: 2026, department: '간호학과'}, minor: {year: 2020, department: '경영학전공'} }),
    [[4, null, null], [2, null, null]])
  assert.deepEqual(additionalMajorProgress([], choices).map(m => m.remaining), [45, 24])
  const more = Array.from({length: 9}, (_, i) => ({ ...first, category: 'minor', subjectCode: 'NEW' + i }))
  assert.equal(additionalMajorProgress(summarizeGrades(more).additionalMajors, choices)[1].remaining, 0)
})

test('다전공 선택·해제에 따라 주전공만 40학점과 원래 기준을 오가고 부전공은 기존 기준을 유지한다', () => {
  const multiple = {year: 2025, department: '경영학과'}
  const minor = {year: 2024, department: '산업디자인학과'}
  const original = getGraduationRequirement('컴퓨터공학과', 2024)
  const rows = [
    first, second,
    {...first, detail: '전필', subjectCode: 'CS02', grade: 'P'},
    {...first, subjectCode: 'CS03', grade: 'F'},
    {...first, subjectCode: 'CS04', grade: undefined},
    {...first, category: 'multiple', name: '회계원리', subjectCode: 'AC01', credits: 4},
    {...first, category: 'minor', name: '디자인사', subjectCode: 'AR01', credits: 2},
  ]
  const check = programs => auditGraduation(rows, original, [], null, programs)
  for (const programs of [{multiple}, {multiple, minor}]) {
    const audit = check(programs)
    assert.equal(audit.majorTarget, 40)
    assert.equal(audit.majorTotal, 6)
    assert.equal(audit.totalCredits, 12)
    assert.equal(audit.primary.remaining, 34)
    assert.equal(audit.primary.combined, true)
    assert.equal(primaryCreditText(audit.primary), '주전공 6 / 40학점 · 34학점 남음')
    assert.match(audit.primary.source.title, /2025학년도 요람 24쪽/)
    assert.equal(audit.additionalProgress[0].target, 45)
    assert.equal(audit.additionalProgress[0].remaining, 41)
  }
  for (const programs of [{minor}, {}, {multiple: {year: 2026, department: '의학과'}}, {multiple: original}]) {
    const audit = check(programs)
    assert.equal(audit.majorTarget, 66)
    assert.equal(audit.primary.remaining, 60)
    assert.equal(audit.primary.combined, false)
    assert.equal(audit.totalCredits, 12)
  }
  assert.match(check({minor}).primary.source.title, /2024학년도 요람 24쪽/)
  assert.equal(original.majorTotal, 66)
  assert.equal(auditGraduation([], getGraduationRequirement('스포츠건강학과', 2024), [], null, {minor}).majorTarget, 72)
  const business = getGraduationRequirement('경영학과', 2024)
  assert.equal(auditGraduation([], business, [], null, {multiple: {year: 2024, department:'컴퓨터공학과'}}).majorTarget, 40)
  // 산업디자인학과는 미술계열 사이에서만 다전공으로 신청할 수 있다.
  assert.equal(auditGraduation([], business, [], null, {multiple: minor}).majorTarget, 66)
})

test('주전공 합산 기준은 선발 연도의 근거를 쓰고 편입 인정·전출 제한·면허 과정을 구분한다', () => {
  const multiple = {year: 2026, department: '경영학과'}
  const result = auditGraduation([first], rule, [], {...transfer, required: 6, elective: 9}, {multiple})
  assert.equal(result.majorTotal, 18)
  assert.equal(result.majorTarget, 66)
  assert.equal(result.primary.remaining, 48)
  assert.equal(result.totalCredits, 69)
  for (const department of ['간호학과','유아교육과','의학과','의예과']) {
    const special = getGraduationRequirement(department, 2026)
    const audit = auditGraduation([], special, [], null, {multiple})
    assert.equal(audit.majorTarget, special.majorTotal)
    assert.equal(audit.primary.review, true)
    assert.equal(audit.allReady, false)
  }
  const old = auditGraduation([], getGraduationRequirement('소프트웨어전공', 2018), [], null,
    {multiple: {year: 2020, department: '경영학전공'}})
  assert.equal(old.primary.remaining, 40)
  assert.match(old.primary.source.title, /학사안내/)
  assert.match(old.primary.source.url, /MENU_ID=1320/)
})

test('재수강 전후로 전공 구분이 달라도 누적 계산에서는 최고 성적 한 건만 남긴다', () => {
  const multiple = { ...second, category: 'multiple', grade: 'A+' }
  const minor = { ...first, category: 'minor', grade: 'P', subjectCode: 'ART01', name: '미술실습' }
  const rows = [first, multiple, minor]
  assert.equal(calculateGpa(rows, true), '0.00')
  assert.equal(calculateGpa(rows, 'multiple'), '4.50')
  assert.equal(auditGraduation(rows, rule, []).majorTotal, 0)
  assert.deepEqual(summarizeGrades(rows).additionalMajors, [
    { category: 'multiple', credits: 3, required: 0, elective: 3, gpa: '4.50' },
    { category: 'minor', credits: 3, required: 0, elective: 3, gpa: null },
  ])
  assert.equal(summarizeGrades(rows).credits, 6)
  assert.deepEqual(summarizeGrades([first]).additionalMajors, [])
  const planned = summarizeGrades([{ ...minor, grade: undefined }])
  assert.equal(planned.additionalMajors[0].credits, 0)
  assert.equal(planned.additionalMajors[0].gpa, null)
})
