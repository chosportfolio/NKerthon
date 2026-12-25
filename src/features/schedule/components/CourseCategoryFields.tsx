import { additionalMajorCategories, categoryLabels, detailForCategory, detailOptions } from '../constants/academicTerms'
import type { CourseCategory } from '../types/schedule'

type CourseCategoryFieldsProps = {
  category: CourseCategory
  detail: string
  catalogMajor?: boolean
  onChange: (category: CourseCategory, detail: string) => void
}

const categories = Object.keys(categoryLabels) as CourseCategory[]

export default function CourseCategoryFields({ category, detail, catalogMajor, onChange }: CourseCategoryFieldsProps) {
  const options: CourseCategory[] = catalogMajor ? ['major', ...additionalMajorCategories] : categories
  return (
    <>
      <label className={catalogMajor ? 'schedule-form-wide' : undefined}>
        <span>과목 구분</span>
        <select value={category} onChange={event => {
          const next = event.target.value as CourseCategory
          onChange(next, detailForCategory(next, detail))
        }}>
          {options.map(value => <option key={value} value={value}>{categoryLabels[value]}</option>)}
        </select>
      </label>
      {!catalogMajor && <label>
        <span>세부 구분</span>
        <select value={detail} onChange={event => onChange(category, event.target.value)}>
          {!detailOptions[category].includes(detail) && <option>{detail}</option>}
          {detailOptions[category].map(option => <option key={option}>{option}</option>)}
        </select>
      </label>}
    </>
  )
}
