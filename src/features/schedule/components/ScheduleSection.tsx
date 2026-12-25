import { ChevronRight, Plus } from 'lucide-react'
import { useBackLayer } from '../../../shared/utils/appHistory'
import { CampusContext, useScheduleSettings } from '../../../shared/api/campus'
import { useEffect, useMemo, useState } from 'react'
import CourseFormModal from './CourseFormModal'
import GradeCalculator from './GradeCalculator'
import { academicTermsFor, currentAcademicTerm, formatAcademicTerm } from '../constants/academicTerms'
import { getScheduleStorageKey, loadScheduleCourses } from '../utils/scheduleStorage'
import { useProgramSync } from '../services/useProgramUpdates'
import { correctCatalogCourse, getCourseMeetings, gradeOnly, isTimelessOnline, needsCatalogCorrection } from '../utils/courseMeetings'
import type { AcademicTerm, CourseDay, ScheduleCourse } from '../types/schedule'
import type { CatalogSemester } from '../types/courseCatalog'
import { loadCourseCatalog } from '../services/courseCatalog'
import { useGraduation } from '../services/useGraduation'
import { defaultCurriculum } from '../utils/curriculum'
import { summarizeGrades } from '../utils/earnedCredits'
import type { Navigate, ScheduleView } from '../../../shared/types/navigation'
import '../schedule.css'

type ScheduleSectionProps = {
  initialView?: ScheduleView
  initialTerm?: AcademicTerm
  navigate: Navigate
  userId: number
  department: string
  studentNumber: string
}

const days: CourseDay[] = ['월', '화', '수', '목', '금', '토']
function minutesFrom(time: string, hour:number) {
  const [h,m]=time.split(':').map(Number)
  return (h-hour)*60+m
}
function RoomLabel({ room }: { room: string }) {
  const parts = room.trim().match(/^(.+?)\s+([A-Za-z]?\d{1,4}(?:-\d+)?호?)$/)
  return <small>{parts ? <>{parts[1]} <b>{parts[2]}</b></> : room}</small>
}

function ScheduleSection({ initialView, initialTerm, navigate, userId, department, studentNumber }: ScheduleSectionProps) {
  useProgramSync()
  const settings = useScheduleSettings(userId)
  const [courses, setCourses] = useState(() => loadScheduleCourses(userId))
  useEffect(() => {
    localStorage.setItem(getScheduleStorageKey(userId), JSON.stringify(courses))
  }, [courses, userId])
  const terms = useMemo(() => academicTermsFor(studentNumber), [studentNumber])
  const [chosenTerm, setSelectedTerm] = useState<AcademicTerm>(initialTerm ?? currentAcademicTerm)
  const selectedTerm = terms.includes(chosenTerm) ? chosenTerm : terms[0]
  const [modal, setModal] = useState<ScheduleView | null>(initialView ?? null)
  const [editingCourse, setEditingCourse] = useState<ScheduleCourse | undefined>()

  const [catalogError, setCatalogError] = useState(false)
  const [fromLink, setFromLink] = useState(Boolean(initialView))
  const closeModal = () => {
    if (fromLink) { history.back(); return }
    setEditingCourse(undefined)
    setModal(null)
  }
  useBackLayer(Boolean(modal) && !fromLink, closeModal)
  useEffect(() => {
    const pending = courses.filter(needsCatalogCorrection)
    if (!pending.length) return
    let active = true
    const semesters = [...new Set(pending.map((course) => course.sourceSemester as CatalogSemester))]
    Promise.allSettled(semesters.map(loadCourseCatalog)).then((results) => {
      if (!active) return
      setCatalogError(results.some((result) => result.status === 'rejected'))
      const originals = new Map(results.flatMap((result) => result.status === 'fulfilled'
        ? result.value.courses.map((course) => [course.id, course] as const) : []))
      const next = courses.map((course) => correctCatalogCourse(course, originals.get(course.catalogId ?? '')))
      if (next.some((course, i) => course !== courses[i])) setCourses(current => current === courses ? next : current)
    })
    return () => { active = false }
  }, [courses])

  const { transfer, curriculum } = settings
  const graduation = useGraduation(courses, curriculum ?? defaultCurriculum(department, studentNumber), transfer, modal !== null)
  const { credits, gpa } = useMemo(() => summarizeGrades(courses), [courses])
  const earnedCredits = (transfer?.total ?? 0) + credits
  const timetableEntries = courses
    .filter((course) => course.term === selectedTerm && !isTimelessOnline(course))
    .flatMap((course, courseIndex) => getCourseMeetings(course)
      .filter((meeting) => days.includes(meeting.day))
      .map((meeting, meetingIndex) => ({ course, courseIndex, meeting, meetingIndex })))
  const weekdays = timetableEntries.some(({ meeting }) => meeting.day === '토') ? days : days.slice(0, 5)
  const timelessCourses = courses.filter((course) => course.term === selectedTerm && isTimelessOnline(course))
  const timetableStartHour = Math.min(9, ...timetableEntries.map(({ meeting }) => Number(meeting.startTime.slice(0, 2))))
  const timetableEndHour = Math.max(18, ...timetableEntries.map(({ meeting }) => Math.ceil(Number(meeting.endTime.slice(0, 2)) + Number(meeting.endTime.slice(3, 5)) / 60)))
  const timetableSlotCount = Math.max(18, (timetableEndHour - timetableStartHour) * 2)

  const saveCourse = (course: ScheduleCourse) => {
    setCourses(current => current.some(item => item.id === course.id)
      ? current.map(item => item.id === course.id ? course : item)
      : [...current, course])
    setSelectedTerm(course.term)
  }

  return (
    <CampusContext.Provider value={settings}>
    <section className="schedule-page">
      <header className="schedule-page-header">
        <div>
          <label className="schedule-term-picker">
            <span className="sr-only">시간표 학기 선택</span>
            <select value={selectedTerm} onChange={(event) => setSelectedTerm(event.target.value as AcademicTerm)}>
              {terms.map((term) => <option value={term} key={term}>{formatAcademicTerm(term)}</option>)}
            </select>
          </label>
        </div>
        <div className="schedule-header-actions">
          <button
            type="button"
            onClick={() => {
              setEditingCourse(undefined)
              setModal('course')
            }}
            aria-label="시간표 추가"
          >
            <Plus size={24} aria-hidden="true"/>
          </button>
        </div>
      </header>
      {catalogError && courses.some(needsCatalogCorrection) && (
        <p className="schedule-save-notice" role="alert">일부 강의의 시간과 이수 구분을 확인하지 못했어요.</p>
      )}

      <div className="timetable-shell">
        <div className={`timetable-grid${weekdays.length === 6 ? ' with-saturday' : ''}`} style={{ minHeight: 30 + timetableSlotCount*34, gridTemplateRows: `30px repeat(${timetableSlotCount}, minmax(0, 1fr))` }}>
          <div className="timetable-corner" />
          {weekdays.map((day, index) => (
            <div className="timetable-day-header" style={{ gridColumn: index + 2 }} key={day}>{day}</div>
          ))}
          {weekdays.map((day, index) => (
            <div className="timetable-day-column" style={{ gridColumn: index + 2, gridRow: `2 / ${timetableSlotCount + 2}`, backgroundSize: `100% ${100 / timetableSlotCount}%` }} key={`${day}-column`} />
          ))}
          {Array.from({ length: timetableEndHour - timetableStartHour }, (_, index) => timetableStartHour + index).map((hour, index) => (
            <time className="timetable-hour" style={{ gridRow: index * 2 + 2 }} key={hour}>
              {hour > 12 ? hour - 12 : hour}
            </time>
          ))}
          {timetableEntries.map(({ course, courseIndex, meeting, meetingIndex }) => {
            const start = minutesFrom(meeting.startTime, timetableStartHour)
            const duration = minutesFrom(meeting.endTime, timetableStartHour)-start
            const total = timetableSlotCount * 30
            const column = weekdays.indexOf(meeting.day) + 2
            return (
              <button
                type="button"
                className={`timetable-course course-color-${courseIndex % 6}`}
                style={{
                  gridColumn: `${column} / ${column + 1}`,
                  gridRow: '2 / -1', top: `calc(${100*start/total}% + 1px)`,
                  height: `calc(${100*duration/total}% - 2px)`,
                }}
                title={`${course.name} · ${meeting.day} ${meeting.startTime}–${meeting.endTime} · ${course.professor || '담당교수 미정'} · ${meeting.room}`}
                aria-label={`${course.name} · ${meeting.room} · 수업 정보 수정`}
                onClick={() => {
                  setEditingCourse(course)
                  setModal('course')
                }}
                key={`${course.id}-${meetingIndex}`}
              >
                <strong style={{ WebkitLineClamp:duration>=90 ? 3 : duration>=45 ? 2 : 1 }}>{course.name}</strong>
                {duration >= 90 && <span>{course.professor || course.detail}</span>}
                {duration >= 45 && <RoomLabel room={meeting.room}/>}
              </button>
            )
          })}
        </div>
      </div>

      {timelessCourses.length > 0 && (
        <section className="timeless-course-section" aria-label="시간 없는 온라인 강의">
          <div className="timeless-course-section-title">
            <strong>E-러닝 · 사이버 강의</strong><span>{timelessCourses.length}과목</span>
          </div>
          <div className="timeless-course-list">
            {timelessCourses.map((course) => (
              <button type="button" key={course.id} onClick={() => { setEditingCourse(course); setModal('course') }}>
                <span><strong>{course.name}</strong><small>{course.professor || '담당교수 미정'}</small></span>
                <em>{course.credits}학점</em>
              </button>
            ))}
          </div>
        </section>
      )}

      <button className="grade-preview-card" type="button" onClick={() => setModal('grades')}>
        <span><strong>학점 계산기</strong><small>성적 · 졸업요건</small></span>
        <span><em>누적 평점</em><b>{gpa}</b><small>/ 4.5</small></span>
        <span><em>{transfer ? '인정 포함' : '누적 학점'}</em><b>{earnedCredits}</b><small>학점</small></span>
        <ChevronRight size={18} aria-hidden="true"/>
      </button>

      {modal === 'course' && (
        <CourseFormModal
          majorCourseNote={graduation.result?.audit.majorCourseNote}
          userId={userId}
          terms={terms}
          initialTerm={selectedTerm}
          initialCourse={editingCourse}
          courses={courses}
          onClose={closeModal}
          onSave={(course) => {
            setFromLink(false)
            saveCourse(course)
            setEditingCourse(undefined)
            setModal(null)
          }}
          onDelete={(courseId) => {
            setCourses((current) => current.filter((course) => course.id !== courseId))
            setEditingCourse(undefined)
            setModal(null)
          }}
        />
      )}
      {(modal === 'grades' || modal === 'graduation') && (
        <GradeCalculator
          userId={userId}
          terms={terms}
          initialView={modal}
          navigate={navigate}
          courses={courses}
          initialTerm={selectedTerm}
          department={department}
          graduation={graduation}
          onClose={closeModal}
          onSave={saveCourse}
          onDelete={(courseId) => setCourses((current) => current.filter((course) => course.id !== courseId || !gradeOnly(course)))}
        />
      )}
    </section>
    </CampusContext.Provider>
  )
}

export default ScheduleSection
