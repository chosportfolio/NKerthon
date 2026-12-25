import { useBackLayer } from '../../../shared/utils/appHistory'
import { useState } from 'react'
import { isSeasonalTerm, type AdditionalMajorCategory } from '../constants/academicTerms'
import type { MajorCourseNote } from '../services/majorClassification'
import type { CatalogCourse, CatalogSemester } from '../types/courseCatalog'
import type { AcademicTerm, ScheduleCourse } from '../types/schedule'
import CourseCatalogBrowser from './CourseCatalogBrowser'
import CourseScheduleForm from './CourseScheduleForm'

type CourseFormModalProps = {
  userId: number
  terms: AcademicTerm[]
  initialTerm: AcademicTerm
  initialQuery?: string
  preferredCategory?: AdditionalMajorCategory
  initialCourse?: ScheduleCourse
  majorCourseNote?: MajorCourseNote
  courses: ScheduleCourse[]
  onClose: () => void
  onSave: (course: ScheduleCourse) => void
  onDelete?: (courseId: string) => void
}

function CourseFormModal(props: CourseFormModalProps) {
  const canSearch = !props.initialCourse && (!isSeasonalTerm(props.initialTerm) || Boolean(props.initialQuery))
  const [selected, setSelected] = useState<{ course?: CatalogCourse; semester?: CatalogSemester } | null>(null)
  const showForm = !canSearch || selected !== null
  const backToCatalog = () => setSelected(null)

  useBackLayer(canSearch && showForm, backToCatalog)
  return (
    <div className="schedule-modal-overlay" role="presentation" onMouseDown={props.onClose}>
      <div className="schedule-modal-stop" onMouseDown={(event) => event.stopPropagation()}>
        {canSearch && <div className="catalog-stage" hidden={showForm}>
          <CourseCatalogBrowser
            majorCourseNote={props.majorCourseNote}
            userId={props.userId}
            schedule={props.courses}
            terms={props.terms}
            initialSemester={props.initialTerm}
            initialQuery={props.initialQuery}
            onClose={props.onClose}
            onDirectAdd={(semester) => setSelected({ semester })}
            onSelect={(course, semester) => setSelected({ course, semester })}
          />
        </div>}
        {showForm && (
          <CourseScheduleForm
            {...props}
            preferredCategory={!selected?.course || selected.course.subjectCode.trim().toUpperCase() === props.initialQuery
              ? props.preferredCategory : undefined}
            catalogCourse={selected?.course}
            catalogSemester={selected?.semester}
            onBack={canSearch ? backToCatalog : undefined}
          />
        )}
      </div>
    </div>
  )
}

export default CourseFormModal
