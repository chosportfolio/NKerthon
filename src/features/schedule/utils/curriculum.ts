import { accountKey } from '../../auth/api/authApi'
import type { AdditionalMajorCategory } from '../constants/academicTerms'
import { admissionYears, inferAdmissionYear, getGraduationRequirement } from '../constants/graduationRequirements'

export type ProgramChoice = { year: number; department: string; semester?: 1 | 2 }
export type AdditionalPrograms = Partial<Record<AdditionalMajorCategory, ProgramChoice>>
export type Curriculum = ProgramChoice & { additional?: AdditionalPrograms }
export const curriculumKey = (id:number) => 'kustom-curriculum-v1-' + accountKey(id)
export function storedCurriculum(id:number):Curriculum|null {
  try {
    const saved = JSON.parse(localStorage.getItem(curriculumKey(id)) || 'null')
    if (admissionYears.includes(saved?.year) && typeof saved.department==='string' &&
        getGraduationRequirement(saved.department,saved.year)) return saved
  } catch { /* Use the account defaults when local preferences are unavailable. */ }
  return null
}
export function defaultCurriculum(department:string, studentNumber:string): Curriculum {
  return {year:inferAdmissionYear(studentNumber), department}
}
export function clearLegacyCurriculum(id:number) {
  try { localStorage.removeItem(curriculumKey(id)) } catch { /* Storage disabled. */ }
}
