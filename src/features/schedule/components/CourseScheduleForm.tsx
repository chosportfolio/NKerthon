import { ArrowLeft, Plus, X } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { type AdditionalMajorCategory, creditOptions, formatAcademicTerm, isAcademicTerm, isSeasonalTerm } from '../constants/academicTerms'
import type { CatalogCourse, CatalogSemester } from '../types/courseCatalog'
import type { MajorCourseNote } from '../services/majorClassification'
import type { AcademicTerm, CourseCategory, CourseDay, CourseMeeting, ScheduleCourse } from '../types/schedule'
import { catalogClassification, meetingTimeOptions, getCourseMeetings, isTimelessOnline, meetingsOverlap, parseCatalogMeetings, scheduleConflict } from '../utils/courseMeetings'
import { inferLiberalArea, liberalAreaOptions } from '../constants/liberalAreas'
import { hasCourseName } from '../utils/academicNames'
import CourseCategoryFields from './CourseCategoryFields'

type CourseScheduleFormProps = {
  terms: AcademicTerm[]
  initialTerm: AcademicTerm
  initialCourse?: ScheduleCourse
  catalogCourse?: CatalogCourse
  preferredCategory?: AdditionalMajorCategory
  catalogSemester?: CatalogSemester
  majorCourseNote?: MajorCourseNote
  courses: ScheduleCourse[]
  onBack?: () => void
  onClose: () => void
  onSave: (course: ScheduleCourse) => void
  onDelete?: (courseId: string) => void
}

const blankMeeting = (): CourseMeeting => ({ day: '월', startTime: '09:00', endTime: '10:30', room: '' })

function CourseScheduleForm({ terms, initialTerm, initialCourse, catalogCourse, preferredCategory, catalogSemester, courses, majorCourseNote, onBack, onClose, onSave, onDelete }: CourseScheduleFormProps) {
  const automaticMeetings = catalogCourse ? parseCatalogMeetings(catalogCourse) : []
  const classification = catalogCourse && catalogClassification(catalogCourse)
  const isElearning = initialCourse
    ? initialCourse.isElearning || isTimelessOnline(initialCourse)
    : catalogCourse?.isElearning
  const [name, setName] = useState(initialCourse?.name ?? catalogCourse?.name ?? '')
  const [professor, setProfessor] = useState(initialCourse?.professor ?? catalogCourse?.professor ?? '')
  const sourceSemester = initialCourse?.sourceSemester ?? (catalogCourse ? catalogSemester : undefined)
  const [term, setTerm] = useState<AcademicTerm>(initialCourse?.term ?? (isSeasonalTerm(initialTerm) ? initialTerm : catalogSemester ?? initialTerm))
  const initialCategory = initialCourse?.category ?? (classification && classification.category !== 'major'
    ? classification.category : preferredCategory ?? 'major')
  const [category, setCategory] = useState<CourseCategory>(initialCategory)
  const [detail, setDetail] = useState(initialCourse?.detail ?? classification?.detail ?? '전필')
  const [liberalArea, setLiberalArea] = useState(initialCourse ? inferLiberalArea(initialCourse) : classification?.liberalArea ?? '')
  const [credits, setCredits] = useState(initialCourse?.credits ?? catalogCourse?.credits ?? 3)
  const [meetings, setMeetings] = useState<CourseMeeting[]>(() => {
    if (initialCourse) return getCourseMeetings(initialCourse)
    return automaticMeetings.length || isElearning ? automaticMeetings : [blankMeeting()]
  })
  const [error, setError] = useState('')
  const isEditing = Boolean(initialCourse)
  const isTimelessCourse = !meetings.length && (detail === '이러닝' || isElearning)
  const note = majorCourseNote?.({ name, subjectCode: initialCourse?.subjectCode ?? catalogCourse?.subjectCode, category, detail })

  const changeCategory = (nextCategory: CourseCategory, nextDetail: string) => {
    setCategory(nextCategory)
    setDetail(nextDetail)
    setLiberalArea(nextCategory === 'liberal' ? liberalAreaOptions[nextDetail]?.[0] ?? '' : '')
    setError('')
    if (nextDetail === '이러닝') setMeetings([])
    else if (!meetings.length && !isElearning) setMeetings([blankMeeting()])
  }

  const updateMeeting = (index: number, patch: Partial<CourseMeeting>) => {
    setMeetings((current) => current.map((meeting, meetingIndex) => meetingIndex === index ? { ...meeting, ...patch } : meeting))
    setError('')
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!hasCourseName(name)) return setError('과목명을 입력해 주세요.')
    const savedMeetings = isTimelessCourse ? [] : meetings
    if (!isTimelessCourse && !savedMeetings.length) return setError('수업 시간을 한 개 이상 등록해 주세요.')
    if (savedMeetings.some((meeting) => !meeting.room.trim())) return setError('모든 수업의 강의실을 입력해 주세요.')
    if (savedMeetings.some((meeting) => meeting.startTime >= meeting.endTime)) return setError('종료 시간은 시작 시간보다 늦어야 합니다.')

    const selfOverlap = savedMeetings.some((meeting, index) => savedMeetings.slice(index + 1).some((other) => meetingsOverlap(meeting, other)))
    if (selfOverlap) return setError('같은 과목 안에서 수업 시간이 서로 겹칩니다.')

    const firstMeeting = savedMeetings[0]
    const course: ScheduleCourse = {
      id: initialCourse?.id ?? crypto.randomUUID(), name: name.trim(), term, category, detail,
      day: firstMeeting?.day, startTime: firstMeeting?.startTime, endTime: firstMeeting?.endTime,
      room: firstMeeting?.room.trim(), meetings: savedMeetings.map((meeting) => ({ ...meeting, room: meeting.room.trim() })),
      credits, grade: initialCourse?.grade,
      isElearning,
      catalogId: initialCourse?.catalogId ?? catalogCourse?.id,
      subjectCode: initialCourse?.subjectCode ?? catalogCourse?.subjectCode,
      section: initialCourse?.section ?? catalogCourse?.section,
      professor: professor.trim(),
      sourceSemester,
      liberalArea: category === 'liberal' ? liberalArea : undefined,
    }
    const conflict = scheduleConflict(course, courses)
    if (conflict) return setError(conflict)
    onSave(course)
  }

  return (
    <section className="schedule-modal course-form-modal" role="dialog" aria-modal="true" aria-labelledby="course-form-title">
      <header>
        {onBack ? <button className="course-form-back" type="button" onClick={onBack} aria-label="과목 목록으로 돌아가기"><ArrowLeft size={22} aria-hidden="true"/></button> : <span />}
        <div><span>{isEditing ? '수업 정보 관리' : catalogCourse ? '강의 정보 자동 적용' : '직접 추가'}</span><h2 id="course-form-title">시간표 {isEditing ? '수정' : '추가'}</h2></div>
        <button type="button" onClick={onClose} aria-label="닫기"><X size={20} aria-hidden="true"/></button>
      </header>
      {(catalogCourse || initialCourse?.catalogId) && (
        <div className="selected-catalog-course">
          <span>{isAcademicTerm(sourceSemester) && `${formatAcademicTerm(sourceSemester)} · `}{catalogCourse?.classification ?? initialCourse?.detail}</span>
          <strong>{catalogCourse?.name ?? initialCourse?.name}</strong>
          <small>{[professor || '담당교수 미정', catalogCourse?.department, `${credits}학점`].filter(Boolean).join(' · ')}</small>
          <em>{isTimelessCourse ? '시간 설정 없이 시간표 하단에 표시됩니다.' : catalogCourse && !automaticMeetings.length ? '표준 시간 정보가 없어 직접 입력이 필요합니다.' : `${meetings.length}개 수업 시간이 자동 적용되었습니다.`}</em>
        </div>
      )}
      <form onSubmit={handleSubmit}>
        {!catalogCourse && <label className="schedule-form-wide"><span>과목명</span><input value={name} onChange={(event) => {setName(event.target.value);setError('')}} placeholder="예: 자료구조" required /></label>}
        {!catalogCourse && <label className="schedule-form-wide"><span>담당 교수</span><input value={professor} onChange={(event) => setProfessor(event.target.value)} placeholder="예: 김건국" /></label>}
        <label className="schedule-form-wide">
          <span>학기</span>
          <select value={term} onChange={(event) => {
            setTerm(event.target.value as AcademicTerm)
            setError('')
          }}>
            {terms.map((item) => <option value={item} key={item}>{formatAcademicTerm(item)}</option>)}
          </select>
        </label>
        {isSeasonalTerm(term) && <p className="schedule-form-wide seasonal-note">학점 계산기의 ‘기타학기’에 자동으로 추가돼요.</p>}
        {(!catalogCourse || classification?.category === 'major') && (
          <CourseCategoryFields category={category} detail={detail} catalogMajor={Boolean(catalogCourse)} onChange={changeCategory} />
        )}
        {note && <p className="major-course-note">{note}</p>}
        {!catalogCourse && <>
          <label><span>학점</span><select value={credits} onChange={(event) => setCredits(Number(event.target.value))}>{creditOptions.map((credit) => <option key={credit} value={credit}>{credit}학점</option>)}</select></label>
          {category === 'liberal' && <label className="schedule-form-wide"><span>교양 영역</span><select value={liberalArea} onChange={(event) => setLiberalArea(event.target.value)} required>{(liberalAreaOptions[detail] ?? []).map((option) => <option key={option}>{option}</option>)}</select></label>}
        </>}

        {isTimelessCourse ? (
          <div className="timeless-course-notice schedule-form-wide">
            <strong>시간 없는 온라인 강의</strong>
            <span>요일·시간·강의실을 입력하지 않고 시간표 하단에 별도로 추가합니다.</span>
          </div>
        ) : <div className="course-meeting-editor schedule-form-wide">
          <div className="course-meeting-heading"><span>수업 시간 및 강의실</span><button type="button" onClick={() => setMeetings((current) => [...current, blankMeeting()])}><Plus size={15} aria-hidden="true"/> 시간 추가</button></div>
          {meetings.map((meeting, index) => (
            <div className="course-meeting-row" key={`${index}-${meeting.day}-${meeting.startTime}`}>
              <label><span>{index + 1}회차 요일</span><select value={meeting.day} onChange={(event) => updateMeeting(index, { day: event.target.value as CourseDay })}>{(['월', '화', '수', '목', '금', '토'] as CourseDay[]).map((weekday) => <option key={weekday}>{weekday}</option>)}</select></label>
              <label><span>시작</span><select value={meeting.startTime} onChange={(event) => updateMeeting(index, { startTime: event.target.value })}>{meetingTimeOptions(meeting.startTime).map((time) => <option key={time}>{time}</option>)}</select></label>
              <label><span>종료</span><select value={meeting.endTime} onChange={(event) => updateMeeting(index, { endTime: event.target.value })}>{meetingTimeOptions(meeting.endTime,true).map((time) => <option key={time}>{time}</option>)}</select></label>
              <label className="meeting-room"><span>강의실</span><input value={meeting.room} onChange={(event) => updateMeeting(index, { room: event.target.value })} placeholder="예: 신공학관 405" required /></label>
              {meetings.length > 1 && <button className="meeting-remove" type="button" onClick={() => setMeetings((current) => current.filter((_, meetingIndex) => meetingIndex !== index))} aria-label={`${index + 1}회차 삭제`}><X size={20} aria-hidden="true"/></button>}
            </div>
          ))}
        </div>}

        {error && <p className="schedule-form-error" role="alert">{error}</p>}
        <div className="schedule-form-actions schedule-form-wide">
          {isEditing && onDelete && <button className="schedule-delete-button" type="button" onClick={() => { if (initialCourse && window.confirm(`'${initialCourse.name}' 수업을 삭제할까요?`)) onDelete(initialCourse.id) }}>삭제</button>}
          <button className="schedule-primary-button" type="submit">{isEditing ? '수정 내용 저장' : catalogCourse ? '자동 시간표 추가' : '시간표에 추가'}</button>
        </div>
      </form>
    </section>
  )
}

export default CourseScheduleForm
