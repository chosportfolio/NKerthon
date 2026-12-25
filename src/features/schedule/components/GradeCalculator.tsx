import { Plus, X } from 'lucide-react'
import { gradeOnly } from '../utils/courseMeetings'
import { hasCourseName } from '../utils/academicNames'
import { useBackLayer } from '../../../shared/utils/appHistory'
import { useCampus } from '../../../shared/api/campus'
import type { Navigate } from '../../../shared/types/navigation'
import { useLayoutEffect, useRef, useState } from 'react'
import { categoryLabels, formatAcademicTerm, isSeasonalTerm, seasonalTermFor, type AdditionalMajorCategory } from '../constants/academicTerms'
import type { ProgramChoice } from '../utils/curriculum'
import { getGraduationRequirement } from '../constants/graduationRequirements'
import { additionalMajorProgress, primaryCourseText, primaryCreditText } from '../services/graduationAudit'
import type { Graduation } from '../services/useGraduation'
import type {
  AcademicTerm,
  CourseGrade,
  ScheduleCourse,
} from '../types/schedule'
import CourseFormModal from './CourseFormModal'
import GradeCourseForm from './GradeCourseForm'
import GraduationProgress from './GraduationProgress'
import { coursesForGradeTerm, gradePoints, summarizeGrades } from '../utils/earnedCredits'

type GradeCalculatorProps = {
  userId: number
  navigate: Navigate
  initialView?: 'grades' | 'graduation'
  courses: ScheduleCourse[]
  terms: AcademicTerm[]
  initialTerm: AcademicTerm
  department: string
  graduation: Graduation
  onClose: () => void
  onSave: (course: ScheduleCourse) => void
  onDelete: (courseId: string) => void
}

const grades = Object.keys(gradePoints) as CourseGrade[]
type CourseAction = { kind: 'add' } | { kind: 'edit' | 'delete'; id: string }

function GradeCalculator({
  userId,
  navigate,
  initialView = 'grades',
  courses,
  terms,
  initialTerm,
  department,
  graduation,
  onClose,
  onSave,
  onDelete,
}: GradeCalculatorProps) {
  const [view, setView] = useState(initialView)
  const [search, setSearch] = useState<{ code: string; category?: AdditionalMajorCategory } | null>(null)
  const [selectedTerm, setSelectedTerm] = useState<AcademicTerm>(initialTerm)
  const { transfer, updateCurriculum } = useCampus()
  const { stored, result } = graduation
  const majorCourseNote = result?.audit.majorCourseNote
  const [draftYear,setDraftYear] = useState<number>()
  const [choiceError,setChoiceError] = useState('')
  const admissionYear = draftYear ?? stored.year
  const selectedDepartment = stored.department
  async function selectCurriculum(year:number,name:string) {
    setChoiceError('')
    if (!getGraduationRequirement(name,year)) {
      setDraftYear(year)
      setChoiceError('해당 연도의 학과를 선택하면 졸업 기준이 저장돼요.')
      return
    }
    setDraftYear(undefined)
    try { await updateCurriculum({...stored,year,department:name}) }
    catch(e) {setChoiceError(e instanceof Error ? e.message : '저장하지 못했어요. 다시 선택하세요.')}
  }
  async function selectAdditional(category: AdditionalMajorCategory, program?: ProgramChoice) {
    setChoiceError('')
    try {
      await updateCurriculum({ ...stored, additional: { ...stored.additional, [category]: program } })
    } catch (error) {
      setChoiceError(error instanceof Error ? error.message : '저장하지 못했어요. 다시 선택하세요.')
    }
  }
  const [gradeTarget, setGradeTarget] = useState('')
  const [action, setAction] = useState<CourseAction | null>(null)
  const [removed, setRemoved] = useState<ScheduleCourse | null>(null)
  const adding = action?.kind === 'add'
  const confirmId = action?.kind === 'delete' ? action.id : ''
  const cancelAction = () => setAction(null)
  useBackLayer(Boolean(action), cancelAction)
  useBackLayer(Boolean(search), () => setSearch(null))

  const seasonal = isSeasonalTerm(selectedTerm)
  const termCourses = coursesForGradeTerm(courses, selectedTerm)
  const { credits, excluded, repeated, gpa, majorGpa, additionalMajors } = summarizeGrades(courses)
  const progress = result?.audit.additionalProgress ?? additionalMajorProgress(additionalMajors, stored.additional)
  const primary = result?.audit.primary
  const earnedCredits = (transfer?.total ?? 0) + credits
  const termSummary = summarizeGrades(termCourses)
  const activeTab = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selectedTerm, view, search])

  const selectTerm = (term: AcademicTerm) => {
    cancelAction()
    setSelectedTerm(term)
  }

  const saveCourse = (course: ScheduleCourse) => {
    onSave(course)
    selectTerm(course.term)
  }
  const formProps = { initialTerm: selectedTerm, terms, courses, majorCourseNote, onSave: saveCourse, onCancel: cancelAction }
  const courseNote = (course: ScheduleCourse) => {
    if (excluded.has(course) || course.grade === 'F') return null
    const note = majorCourseNote?.(course)
    return note && <small className="major-course-note">{note}</small>
  }

  return (
    <>
      <div className="schedule-modal-overlay" inert={Boolean(search)} hidden={Boolean(search)} role="presentation" onMouseDown={onClose}>
        <section
          className="schedule-modal grade-calculator-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grade-calculator-title"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header>
            <div><span>{selectedDepartment}</span><h2 id="grade-calculator-title">학사 계산기</h2></div>
            <button type="button" onClick={onClose} aria-label="닫기"><X size={20} aria-hidden="true"/></button>
          </header>

          <nav className="calculator-view-tabs" aria-label="계산기 화면 선택">
            <button className={view === 'grades' ? 'is-active' : ''} type="button" onClick={() => setView('grades')}>학점 계산</button>
            <button className={view === 'graduation' ? 'is-active' : ''} type="button" onClick={() => { cancelAction(); setView('graduation') }}>졸업 이수 현황</button>
          </nav>

          {view === 'grades' ? (
            <>
              <div className="grade-summary">
                <div><span>전체 평점</span><strong>{gpa}</strong><small>/ 4.5</small></div>
                <div><span>주전공 평점</span><strong>{majorGpa}</strong><small>/ 4.5</small></div>
                <div><span>{transfer ? '인정 포함' : '취득 학점'}</span><strong>{earnedCredits}</strong><small>학점</small></div>
                {primary?.showPrimary && <div className="grade-major-row">
                  <button type="button" onClick={() => { cancelAction(); setView('graduation') }}>
                    {primaryCreditText(primary)}
                    {primary.checklist.verified && <span> · {primaryCourseText(primary)}</span>}
                  </button>
                </div>}
                {progress.filter(major => major.active).map(major => (
                  <div className="grade-major-row" key={major.category}>
                    <b>{categoryLabels[major.category]}</b>
                    <span>평점 <strong>{major.gpa ?? '—'}</strong></span>
                    <span>{result?.audit.overlaps.size ? '졸업 반영' : '취득'} <strong>{major.credits}</strong>학점</span>
                    <button type="button" onClick={() => { cancelAction(); setView('graduation') }}>
                      {major.selection?.blocked ? major.program?.department + ' · ' + (major.selection.askSemester && !major.program?.semester ? '선발 학기 확인' : '신청 제한')
                        : major.program && major.remaining !== null
                        ? major.program.department + ' · ' + (major.remaining ? major.remaining + '학점 남음' : '학점 충족')
                        : categoryLabels[major.category] + ' 학과 선택'}
                    </button>
                  </div>
                ))}
              </div>

              {!!result?.audit.overlaps.size && <p className="graduation-notice">전공 간 동명 과목을 한 번만 반영해 졸업 인정 학점은 {result.audit.totalCredits}학점이에요. 세부 내역은 졸업 이수 현황에서 확인하세요.</p>}
              {repeated.size > 0 && <p className="graduation-notice">재수강 {repeated.size}과목은 누적 평점과 취득학점에 최고 성적 한 번만 반영합니다. 학기별 수치는 당시 성적입니다.</p>}
              <nav className="grade-term-tabs" aria-label="학기 선택">
                <div className="grade-regular-terms">
                  {terms.filter(term => !isSeasonalTerm(term)).map((term) => (
                    <button
                      ref={term === selectedTerm ? activeTab : undefined}
                      className={term === selectedTerm ? 'is-active' : ''}
                      aria-pressed={term === selectedTerm}
                      type="button"
                      onClick={() => selectTerm(term)}
                      key={term}
                    >
                      {formatAcademicTerm(term)}
                    </button>
                  ))}
                </div>
                <button
                  className={seasonal ? 'is-active' : ''}
                  aria-pressed={seasonal}
                  type="button"
                  onClick={() => selectTerm(seasonalTermFor(selectedTerm))}
                >
                  기타학기
                </button>
              </nav>

              <div className="term-grade-heading">
                <div>
                  <h3>{seasonal ? '기타학기' : formatAcademicTerm(selectedTerm)}</h3>
                  <span>평점 <strong>{termSummary.gpa}</strong> · 취득 {termSummary.credits}학점</span>
                  {termSummary.additionalMajors.map(major => (
                    <span className="term-major-summary" key={major.category}>
                      {categoryLabels[major.category]} 평점 {major.gpa ?? '—'} · 취득 {major.credits}학점
                    </span>
                  ))}
                </div>
                <button type="button" aria-expanded={adding} onClick={() => setAction(adding ? null : { kind: 'add' })}>
                  {adding ? '취소' : <><Plus size={15} aria-hidden="true"/> 과목 추가</>}
                </button>
              </div>

              {adding && <GradeCourseForm {...formProps} />}

              <div className="grade-course-list">
                <div className="grade-list-heading"><strong>과목별 성적</strong><span>{termCourses.length}과목</span></div>
                {termCourses.length === 0 ? (
                  <p className="empty-grade-list">{seasonal ? '시간표에 하계·동계 계절학기 수업을 추가하면 여기에 표시돼요.' : '이 학기에 등록된 과목이 없습니다.'}</p>
                ) : termCourses.map((course) => action?.kind === 'edit' && action.id === course.id ? (
                  <GradeCourseForm key={course.id} {...formProps} initialCourse={course} />
                ) : (
                  <article key={course.id}>
                    <div>
                      <strong>{hasCourseName(course.name) ? course.name : '과목명 누락 · 학점 계산 제외'}</strong>
                      {seasonal && <small className="seasonal-note">{formatAcademicTerm(course.term)}</small>}
                      {excluded.has(course) && <small className="repeat-excluded">누적 제외 · {formatAcademicTerm(excluded.get(course)!.term)} {excluded.get(course)?.grade} 반영</small>}
                      <small>{categoryLabels[course.category]} · {course.detail}{course.liberalArea ? ` · ${course.liberalArea}` : ''} · {course.credits}학점</small>
                      {courseNote(course)}
                    </div>
                    <select
                      autoFocus={course.id === gradeTarget}
                      disabled={!hasCourseName(course.name)}
                      value={course.grade ?? ''}
                      aria-label={`${seasonal ? formatAcademicTerm(course.term) + ' ' : ''}${course.name} 성적`}
                      onChange={event => onSave({ ...course, grade: event.target.value as CourseGrade || undefined })}
                    >
                      <option value="">미입력</option>
                      {grades.map((item) => <option key={item}>{item}</option>)}
                    </select>
                    <button type="button" className="grade-edit" aria-label={course.name + ' 과목 수정'}
                      onClick={() => setAction({ kind: 'edit', id: course.id })}>수정</button>
                    {gradeOnly(course) && <button type="button" className="grade-only-delete"
                      aria-label={course.name+' 성적 기록 삭제'} aria-expanded={confirmId===course.id}
                      onClick={() => setAction(confirmId === course.id ? null : { kind: 'delete', id: course.id })}>삭제</button>}
                    {!hasCourseName(course.name) && <form className="grade-name-repair" onSubmit={event=>{
                      event.preventDefault()
                      const input = event.currentTarget.querySelector('input')!
                      if (hasCourseName(input.value)) onSave({ ...course, name: input.value.trim() })
                      else { input.setCustomValidity('과목명을 입력해 주세요.');input.reportValidity() }
                    }}>
                      <input aria-label="누락된 과목명" placeholder="과목명 입력" required onInput={event=>event.currentTarget.setCustomValidity('')}/>
                      <button type="submit">이름 저장</button>
                    </form>}
                    {confirmId===course.id && gradeOnly(course) && <section className="grade-confirm" aria-label="성적 삭제 확인">
                      <strong>‘{course.name}’ 성적을 삭제할까요?</strong>
                      <button autoFocus type="button" onClick={cancelAction}>취소</button>
                      <button type="button" onClick={()=>{
                        setRemoved(course)
                        onDelete(course.id)
                        cancelAction()
                      }}>성적 삭제</button>
                    </section>}
                  </article>
                ))}
              </div>
              {removed && !courses.some(c=>c.id===removed.id) && <div className="grade-undo" role="status">
                <span>{removed.name} 성적을 삭제했어요.</span>
                <button autoFocus type="button" onClick={() => { saveCourse(removed); setRemoved(null) }}>되돌리기</button>
              </div>}
            </>
          ) : (
            <>
            {choiceError && <p role="alert">{choiceError}</p>}
            <GraduationProgress
              courses={courses}
              department={department}
              graduation={graduation}
              onDepartmentChange={name=>selectCurriculum(admissionYear,name)}
              onAdditionalChange={selectAdditional}
              admissionYear={admissionYear}
              onEnterGrade={(course) => {
                selectTerm(course.term)
                setGradeTarget(course.id)
                setView('grades')
              }}
              onSearch={(code, category) => setSearch({ code, category })}
              onAsk={(draft) => navigate({ tab: 'assistant', draft })}
              onAdmissionYearChange={year=>selectCurriculum(year,selectedDepartment)}
            />
            </>
          )}
        </section>
      </div>
      {search && (
        <CourseFormModal
          majorCourseNote={majorCourseNote}
          userId={userId}
          terms={terms}
          initialTerm={selectedTerm}
          courses={courses}
          initialQuery={search.code}
          preferredCategory={search.category}
          onClose={() => setSearch(null)}
          onSave={(course) => {
            saveCourse(course)
            setSearch(null)
          }}
        />
      )}
    </>
  )
}

export default GradeCalculator
