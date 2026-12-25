import type { CatalogCourse } from '../types/courseCatalog'
import type { CourseDay, CourseMeeting, ScheduleCourse } from '../types/schedule'

const meetingPattern = /([월화수목금토])\s*(\d{1,2}:?\d{2})\s*-\s*(\d{1,2}:?\d{2})(?:\s*\(([^)]*)\))?/g

function normalizeTime(value: string) {
  const digits = value.replace(':', '').padStart(4, '0')
  const hour = Number(digits.slice(0, 2))
  const minute = Number(digits.slice(2))
  if (hour > 23 || minute > 59) return ''
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function parseCatalogMeetings(course: Pick<CatalogCourse, 'sourceSchedule'>): CourseMeeting[] {
  const meetings: CourseMeeting[] = []
  for (const match of course.sourceSchedule.matchAll(meetingPattern)) {
    const startTime = normalizeTime(match[2])
    const endTime = normalizeTime(match[3])
    if (!startTime || !endTime || startTime >= endTime) continue
    const meeting = {
      day: match[1] as CourseDay,
      startTime,
      endTime,
      room: (match[4] ?? '강의실 미정').trim(),
    }
    if (!meetings.some((item) => item.day === meeting.day && item.startTime === meeting.startTime && item.endTime === meeting.endTime && item.room === meeting.room)) {
      meetings.push(meeting)
    }
  }
  return meetings
}

export function getCourseMeetings(course: ScheduleCourse): CourseMeeting[] {
  if (course.meetings?.length) return course.meetings
  if (course.day && course.startTime && course.endTime) {
    return [{ day: course.day, startTime: course.startTime, endTime: course.endTime, room: course.room || '강의실 미정' }]
  }
  return []
}

export function meetingsOverlap(first: CourseMeeting, second: CourseMeeting) {
  return first.day === second.day && first.startTime < second.endTime && first.endTime > second.startTime
}

export function catalogStatus(course: Pick<CatalogCourse, 'id'|'subjectCode'|'section'>,
  term: string, schedule: ScheduleCourse[]) {
  const code = course.subjectCode.trim().toUpperCase()
  let otherSection = false
  for (const saved of schedule) {
    if (saved.term !== term) continue
    if (course.id && saved.catalogId === course.id) return 'registered'
    if (code && code === saved.subjectCode?.trim().toUpperCase()) {
      if (course.section && course.section === saved.section) return 'registered'
      if (saved.section) otherSection = true
    }
  }
  return otherSection ? 'other-section' : 'available'
}

export function scheduleConflict(course: ScheduleCourse, courses: ScheduleCourse[]) {
  const others = courses.filter(item => item.id !== course.id && item.term === course.term)
  if (course.catalogId && catalogStatus({
    id: course.catalogId, subjectCode: course.subjectCode ?? '', section: course.section ?? '',
  }, course.term, others) === 'registered') return '이미 이 학기 시간표에 등록한 분반이에요.'

  const meetings = getCourseMeetings(course)
  const overlapping = others.find(item => getCourseMeetings(item).some(saved =>
    meetings.some(meeting => meetingsOverlap(saved, meeting))))
  return overlapping ? `'${overlapping.name}' 수업과 시간이 겹칩니다.` : ''
}

export function isTimelessOnline(course: ScheduleCourse) {
  return (course.isElearning || course.detail === '이러닝') && getCourseMeetings(course).length === 0
}

// 수업 방식과 이수 구분은 독립적이다. 과거 학기의 인성·실무·계열핵심도 교양으로 집계한다.
export function catalogClassification(course: CatalogCourse): Pick<ScheduleCourse, 'category' | 'detail' | 'liberalArea'> {
  const detail = course.classification.trim()
  if (detail === '전필' || detail === '전선') return { category: 'major', detail }
  if (['기초', '심화', '소양'].includes(detail)) return { category: 'liberal', detail, liberalArea: course.area }
  if (['인성', '실무', '핵심'].includes(detail)) {
    const area = detail === '핵심' ? '계열핵심' : detail === '실무' ? course.area.replace(/영역$/, '') : detail
    return { category: 'liberal', detail: '소양', liberalArea: area }
  }
  return { category: 'other', detail: detail || '자선' }
}

export function needsCatalogCorrection(course: ScheduleCourse) {
  return Boolean(course.catalogId && course.sourceSemester && (
    (course.detail === '이러닝' && course.isElearning === undefined)
    || (course.category === 'other' && ['인성', '실무', '핵심'].includes(course.detail))
    || (course.category === 'liberal' && !course.liberalArea)
  ))
}

export function correctCatalogCourse(course: ScheduleCourse, original?: CatalogCourse): ScheduleCourse {
  if (!original || !needsCatalogCorrection(course) || original.id !== course.catalogId
    || (course.subjectCode && course.subjectCode !== original.subjectCode)) return course
  const classification = catalogClassification(original)
  if (course.category === 'liberal') {
    return classification.liberalArea ? { ...course, liberalArea: classification.liberalArea } : course
  }
  if (course.detail !== '이러닝') {
    return original.classification === course.detail ? { ...course, ...classification } : course
  }
  if (!original.isElearning) return course
  const existing = getCourseMeetings(course)
  const meetings = existing.length ? existing : parseCatalogMeetings(original)
  return { ...course, ...classification, isElearning: true, meetings, ...meetings[0] }
}

export function meetingTimeOptions(current: string, end = false) {
  const options = Array.from({length:30}, (_, index) => {
    const minutes = 8*60 + (index + Number(end))*30
    return String(Math.floor(minutes/60)).padStart(2,'0') + ':' + String(minutes%60).padStart(2,'0')
  })
  if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(current) && !options.includes(current)) options.push(current)
  return options.sort()
}

// Only the calculator creates records without meetings or a course listing.
export function gradeOnly(course: ScheduleCourse) {
  return !course.catalogId && !course.isElearning && course.detail !== '이러닝' && !getCourseMeetings(course).length
}

type GradeFields = Pick<ScheduleCourse, 'name' | 'term' | 'category' | 'detail' | 'liberalArea' | 'credits' | 'grade'>

export function courseFromGradeForm(fields: GradeFields, original?: ScheduleCourse): ScheduleCourse {
  const course = {
    ...original,
    ...fields,
    id: original?.id ?? crypto.randomUUID(),
    name: fields.name.trim(),
    liberalArea: fields.category === 'liberal' ? fields.liberalArea : undefined,
  }
  // 구버전은 수업 방식도 세부 구분에 저장했다. 이수 구분을 고쳐도 온라인 강의는 시간표에 남긴다.
  if (original && isTimelessOnline(original) && fields.detail !== '이러닝') course.isElearning = true
  return course
}
