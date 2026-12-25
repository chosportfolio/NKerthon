import { useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { creditOptions, detailOptions, formatAcademicTerm, isSeasonalTerm } from '../constants/academicTerms'
import { liberalAreaOptions } from '../constants/liberalAreas'
import type { MajorCourseNote } from '../services/majorClassification'
import type { AcademicTerm, CourseCategory, CourseGrade, ScheduleCourse } from '../types/schedule'
import { hasCourseName } from '../utils/academicNames'
import { courseFromGradeForm, gradeOnly, scheduleConflict } from '../utils/courseMeetings'
import { gradePoints } from '../utils/earnedCredits'
import CourseCategoryFields from './CourseCategoryFields'

type GradeCourseFormProps = {
  initialCourse?: ScheduleCourse
  majorCourseNote?: MajorCourseNote
  initialTerm: AcademicTerm
  terms: AcademicTerm[]
  courses: ScheduleCourse[]
  onSave: (course: ScheduleCourse) => void
  onCancel: () => void
}

function GradeCourseForm({ initialCourse, initialTerm, terms, courses, majorCourseNote, onSave, onCancel }: GradeCourseFormProps) {
  const form = useRef<HTMLFormElement>(null)
  const [term, setTerm] = useState(initialCourse?.term ?? initialTerm)
  const [name, setName] = useState(initialCourse?.name ?? '')
  const [category, setCategory] = useState<CourseCategory>(initialCourse?.category ?? 'major')
  const [detail, setDetail] = useState(initialCourse?.detail ?? detailOptions[category][0])
  const [liberalArea, setLiberalArea] = useState(initialCourse?.liberalArea ?? '')
  const [credits, setCredits] = useState(initialCourse?.credits ?? 3)
  const [grade, setGrade] = useState<CourseGrade | ''>(initialCourse ? initialCourse.grade ?? '' : 'A0')

  useLayoutEffect(() => {
    form.current?.scrollIntoView({ block: initialCourse ? 'start' : 'nearest' })
  }, [initialCourse])

  const termOptions: AcademicTerm[] = initialCourse ? terms : terms.filter(isSeasonalTerm)
  const areas = liberalAreaOptions[detail] ?? []
  const note = majorCourseNote?.({ name, subjectCode: initialCourse?.subjectCode, category, detail })
  const conflict = initialCourse && term !== initialCourse.term
    ? scheduleConflict({ ...initialCourse, term }, courses) : ''

  const changeCategory = (nextCategory: CourseCategory, nextDetail: string) => {
    setCategory(nextCategory)
    setDetail(nextDetail)
    setLiberalArea(liberalAreaOptions[nextDetail]?.[0] ?? '')
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!hasCourseName(name) || conflict) return
    onSave(courseFromGradeForm({
      name, term, category, detail, credits,
      grade: grade || undefined, liberalArea: liberalArea || undefined,
    }, initialCourse))
  }

  return (
    <form ref={form} className="grade-add-form" aria-label={initialCourse ? '과목 수정' : '과목 추가'}
      onSubmit={submit} onKeyDown={event => { if (event.key === 'Escape') onCancel() }}>
      {initialCourse && <header className="grade-add-wide">
        <strong>과목 수정</strong>
        {!gradeOnly(initialCourse) && <small>시간표에도 함께 반영돼요.</small>}
      </header>}
      {(initialCourse || isSeasonalTerm(initialTerm)) && (
        <label className="grade-add-wide">
          <span>수강 학기</span>
          <select value={term} onChange={event => setTerm(event.target.value as AcademicTerm)}>
            {!termOptions.includes(term) && <option value={term}>{formatAcademicTerm(term)}</option>}
            {termOptions.map(item => <option key={item} value={item}>{formatAcademicTerm(item)}</option>)}
          </select>
        </label>
      )}
      {conflict && <p className="schedule-form-error" role="alert">{conflict}</p>}
      <label className="grade-add-wide">
        <span>과목명</span>
        <input autoFocus={Boolean(initialCourse)} value={name} onChange={event => setName(event.target.value)} placeholder="과목명을 입력하세요" required />
        {name && !hasCourseName(name) && <span role="alert">공백을 제외한 과목명을 입력해 주세요.</span>}
      </label>
      <CourseCategoryFields category={category} detail={detail} onChange={changeCategory} />
      {note && <p className="major-course-note">{note}</p>}
      {category === 'liberal' && <label className="grade-add-wide">
        <span>교양 영역</span>
        <select value={liberalArea} onChange={event => setLiberalArea(event.target.value)}>
          {!areas.includes(liberalArea) && <option value={liberalArea}>{liberalArea || '미지정'}</option>}
          {areas.map(option => <option key={option}>{option}</option>)}
        </select>
      </label>}
      <label>
        <span>이수 학점</span>
        <select value={credits} onChange={event => setCredits(Number(event.target.value))}>
          {!creditOptions.includes(credits) && <option value={credits}>{credits}학점</option>}
          {creditOptions.map(credit => <option value={credit} key={credit}>{credit}학점</option>)}
        </select>
      </label>
      <label>
        <span>성적</span>
        <select value={grade} onChange={event => setGrade(event.target.value as CourseGrade | '')}>
          {initialCourse && <option value="">미입력</option>}
          {Object.keys(gradePoints).map(item => <option key={item}>{item}</option>)}
        </select>
      </label>
      <div className="grade-add-wide grade-form-actions">
        {initialCourse && <button type="button" onClick={onCancel}>취소</button>}
        <button className="grade-add-submit" type="submit" disabled={!hasCourseName(name) || Boolean(conflict)}>
          {initialCourse ? '수정 내용 저장' : '이 학기에 추가'}
        </button>
      </div>
    </form>
  )
}

export default GradeCourseForm
