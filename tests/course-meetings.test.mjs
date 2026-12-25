import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { detailForCategory } from '../src/features/schedule/constants/academicTerms.ts'
import {
  catalogClassification, correctCatalogCourse, courseFromGradeForm, gradeOnly, isTimelessOnline,
  meetingsOverlap, needsCatalogCorrection, parseCatalogMeetings, scheduleConflict,
} from '../src/features/schedule/utils/courseMeetings.ts'

const { courses } = JSON.parse(readFileSync('public/course-catalog/2026-2.json', 'utf8'))

test('주전공·다전공·부전공 사이에서 전필·전선과 강의 정보가 유지된다', () => {
  const original = {
    id: 'one', term: '2026-2', name: '회계원리', category: 'major', detail: '전선', credits: 3,
    subjectCode: 'AC01', catalogId: 'catalog', grade: 'B+', isElearning: true, meetings: [],
  }
  for (const category of ['multiple', 'minor', 'major']) {
    assert.equal(detailForCategory(category, '전필'), '전필')
    const detail = detailForCategory(category, original.detail)
    const edited = courseFromGradeForm({ ...original, category, detail }, original)
    assert.deepEqual(edited, { ...original, category, liberalArea: undefined })
    assert.equal(isTimelessOnline(edited), true)
    assert.equal(needsCatalogCorrection(edited), false)
  }
  assert.equal(detailForCategory('multiple', '기초'), '전필')
  assert.equal(detailForCategory('liberal', '전선'), '기초')
})

test('학점 계산기에서 이수 구분을 고쳐도 과목 ID, 시간표 정보와 성적 미입력 상태를 보존한다', () => {
  const original = {
    id: 'saved', name: '자료구죠', term: '2026-2', category: 'liberal', detail: '기초', liberalArea: '글쓰기', credits: 2,
    catalogId: 'catalog', sourceSemester: '2026-2', subjectCode: 'CS01', section: '01', professor: '담당교수',
    meetings: parseCatalogMeetings({ sourceSchedule: '월0900-1030(101), 목1430-1600(102)' }),
  }
  const fields = { name: ' 자료구조 ', term: '2026-2', category: 'major', detail: '전필', credits: 3, grade: undefined }
  const result = courseFromGradeForm(fields, original)
  assert.deepEqual(result, { ...original, ...fields, name: '자료구조', liberalArea: undefined })
  assert.equal(original.name, '자료구죠')
  assert.equal(gradeOnly(result), false)
  const online = courseFromGradeForm(fields, { ...original, category: 'other', detail: '이러닝', meetings: [] })
  assert.equal(isTimelessOnline(online), true)
  assert.equal(gradeOnly(online), false)
  const manual = courseFromGradeForm({ ...fields, grade: 'P' })
  assert.ok(manual.id)
  assert.equal(gradeOnly(manual), true)
  assert.equal(courseFromGradeForm(fields, manual).grade, undefined)
})

test('과목 수정은 자기 수업을 제외하고 옮길 학기의 분반과 모든 수업 시간을 검사한다', () => {
  const course = {
    id: 'a', term: '2026-1', catalogId: 'catalog-1', subjectCode: 'CS01', section: '01',
    meetings: parseCatalogMeetings({ sourceSchedule: '월0900-1030(101), 목1430-1600(102)' }),
  }
  const other = { id: 'b', term: '2026-summer', name: '알고리즘', day: '목', startTime: '15:00', endTime: '17:00' }
  const moved = { ...course, term: other.term }
  assert.equal(scheduleConflict(course, [course, other]), '')
  assert.match(scheduleConflict(moved, [course, other]), /알고리즘.*겹칩니다/)
  assert.equal(scheduleConflict(moved, [course, { ...other, startTime: '16:00' }]), '')
  assert.match(scheduleConflict(moved, [{ ...other, catalogId: course.catalogId }]), /분반/)
  assert.match(scheduleConflict(moved, [{ ...other, subjectCode: 'cs01', section: '01' }]), /분반/)
  assert.equal(scheduleConflict({ id: 'manual', term: other.term }, [course, other]), '')
})

test('혼합 강의의 두 시간대를 복원하고 기존 성적·학기·직접 입력 과목을 보존한다', () => {
  const original = courses.find(c => c.name === '미래융합환경디자인')
  const saved = {
    id: 'local', name: original.name, catalogId: original.id, subjectCode: original.subjectCode, grade: 'A0',
    sourceSemester: '2026-2', term: '2026-2', category: 'other', detail: '이러닝', meetings: [],
  }
  const result = correctCatalogCourse(saved, original)
  assert.equal(result.id, 'local')
  assert.equal(result.term, saved.term)
  assert.equal(result.grade, saved.grade)
  assert.equal(result.category, 'major')
  assert.equal(result.detail, '전선')
  assert.equal(isTimelessOnline(result), false)
  assert.deepEqual(result.meetings.map(m => [m.day, m.startTime, m.endTime]), [
    ['금', '13:00', '14:30'], ['금', '14:30', '16:00'],
  ])
  assert.equal(meetingsOverlap(...result.meetings), false)
  assert.ok(meetingsOverlap(result.meetings[1], { day: '금', startTime: '15:00', endTime: '16:00' }))
  assert.equal(needsCatalogCorrection(result), false)
  assert.equal(correctCatalogCourse(saved, { ...original, subjectCode: 'different' }), saved)
  const manual = { ...saved, catalogId: undefined }
  assert.equal(correctCatalogCourse(manual, original), manual)
})

test('2026-2 이러닝 강의의 시간 유무와 전공·교양 구분을 독립적으로 처리한다', () => {
  const online = courses.filter(c => c.isElearning).map(course => ({
    ...catalogClassification(course), isElearning: true, meetings: parseCatalogMeetings(course),
  }))
  assert.equal(online.length, 73)
  assert.equal(online.filter(isTimelessOnline).length, 49)
  assert.equal(online.filter(c => c.category === 'major').length, 42)
  assert.equal(online.filter(c => c.category === 'liberal').length, 31)
  assert.ok(online.some(c => isTimelessOnline(c) && c.category === 'liberal' && c.liberalArea))
})

test('토요일과 구 교양 구분도 읽고 잘못된 시간은 제외한다', () => {
  assert.deepEqual(parseCatalogMeetings({ sourceSchedule: '토900-1030(온라인), 월1300-1200, 화2550-2690' }),
    [{ day: '토', startTime: '09:00', endTime: '10:30', room: '온라인' }])
  assert.equal(catalogClassification({ classification: '인성', area: '나' }).liberalArea, '인성')
  assert.equal(catalogClassification({ classification: '핵심' }).liberalArea, '계열핵심')
  assert.equal(catalogClassification({ classification: '실무', area: 'IT활용영역' }).liberalArea, 'IT활용')
})
