import { ArrowUpRight, Check, ChevronDown, Minus } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { useCampus } from '../../../shared/api/campus'
import TransferCredits from './TransferCredits'
import AdditionalMajorFields from './AdditionalMajorFields'
import AdditionalCourseList from './AdditionalCourseList'
import MajorCourseList from './MajorCourseList'
import DepartmentNotices from './DepartmentNotices'
import type { AdditionalCourseCheck } from '../services/additionalMajorCourses'
import { categoryLabels, compareAcademicTerms, type AdditionalMajorCategory } from '../constants/academicTerms'
import { admissionYears, departmentsForYear } from '../constants/graduationRequirements'
import type { ScheduleCourse } from '../types/schedule'
import type { Graduation } from '../services/useGraduation'
import { handbookSources } from '../data/programUpdates'
import { primaryCourseText, primaryCreditText } from '../services/graduationAudit'
import { creditRuleUrl } from '../constants/departmentGuidance'
import { normalizeDepartment } from '../utils/academicNames'
import type { ProgramChoice } from '../utils/curriculum'

type GraduationProgressProps = {
  courses: ScheduleCourse[]
  department: string
  admissionYear: number
  graduation: Graduation
  onDepartmentChange: (department: string) => void
  onAdditionalChange: (category: AdditionalMajorCategory, program?: ProgramChoice) => void
  onEnterGrade: (course: ScheduleCourse) => void
  onAsk: (draft: string) => void
  onSearch: (code: string, category?: AdditionalMajorCategory) => void
  onAdmissionYearChange: (year: number) => void
}

type ProgressItemProps = {
  label: string
  current: number | null
  target: number
  featured?: boolean
  note?: string
  children?: ReactNode
}

function ProgressItem({ label, current, target, featured = false, children, note }: ProgressItemProps) {
  if (!target) return null
  if (current === null) return (
    <article className="graduation-progress-item">
      <div className="graduation-progress-heading">
        <div><strong>{label}</strong><span>요람 기준</span></div>
        <b>—<small> / {target}</small></b>
      </div>
    </article>
  )
  const percent = Math.min(100, Math.round((current / target) * 100))
  const remaining = Math.max(0, target - current)

  return (
    <article className={`graduation-progress-item${featured ? ' is-featured' : ''}`}>
      <div className="graduation-progress-heading">
        <div><strong>{label}</strong><span>{note || (remaining ? `${remaining}학점 남음` : '학점 충족')}</span></div>
        <b>{current}<small> / {target}</small></b>
      </div>
      <div className="graduation-progress-track" aria-label={`${label} ${percent}%`}>
        <span style={{ width: `${percent}%` }} />
      </div>
      {children}
    </article>
  )
}

function GraduationProgress({
  courses,
  department,
  admissionYear,
  onAdmissionYearChange,
  graduation,
  onDepartmentChange,
  onAdditionalChange,
  onEnterGrade,
  onAsk,
  onSearch,
}: GraduationProgressProps) {
  const { curriculum, transfer } = useCampus()
  const primarySection = useRef<HTMLElement>(null)
  const result = graduation.result?.requirement.year === admissionYear ? graduation.result : null
  const selectedMajors = Object.values(curriculum?.additional ?? {}).map(program => normalizeDepartment(program.department))
  const profile = (
    <div className="graduation-profile-row">
      <label>
        <span>계산에 적용할 학과</span>
        <select value={result?.requirement.department ?? ''} disabled={!admissionYear} onChange={(event) => onDepartmentChange(event.target.value)}>
          {!result && <option disabled value="">{admissionYear ? '학과 선택' : department}</option>}
          {departmentsForYear(admissionYear).map((name) => <option key={name} disabled={selectedMajors.includes(normalizeDepartment(name))}>{name}</option>)}
        </select>
      </label>
      <label>
        <span>{transfer ? '교육과정 연도' : '입학연도'}</span>
          <select value={admissionYear} onChange={(event) => {
            onAdmissionYearChange(Number(event.target.value))
          }}>
          {!admissionYear && <option disabled value={0}>선택해 주세요</option>}
          {admissionYears.map((year) => <option key={year}>{year}</option>)}
        </select>
      </label>
    </div>
  )

  if (!result) {
    return (
      <div className="graduation-view">
        {profile}
        <TransferCredits />
        <div className="graduation-empty">
          <strong>{admissionYear ? `${department}의 ${admissionYear}학년도 기준을 찾지 못했어요.` : '학번에서 입학연도를 확인할 수 없어요.'}</strong>
          <p>입학연도와 당시 소속 학과를 선택해 주세요. 프로필은 변경되지 않습니다.</p>
        </div>
      </div>
    )
  }

  const { requirement, required: requiredMajorCourses, audit } = result
  const needsMajors = Boolean(requirement.majorRequired)
  const majorStatus = graduation.status
  const splitReady = !needsMajors || majorStatus === 'ready'
  const {
    campusCredits, majorTarget, totalCredits, majorRequired, majorElective, majorTotal, majorCourses,
    appliedAsRequired, appliedAsElective,
    liberalTotal, handbookPages, certificate,
    primary, additionalProgress: additionalMajors, baseCreditReady, additionalReady, additionalCoursesReady,
    areas, repeated, allReady: eligible, fixed, choices, majorCount, completedCount, reviewNote, medicine,
  } = audit
  const { checklist } = primary
  const { split, electiveReview } = audit
  const guidance = split?.guidance
  const showPrimaryList = primary.showPrimary && checklist.verified && !split
  const preview = [
    ...checklist.missing.slice(0, 3).map(course => course.name),
    ...(checklist.missing.length > 3 ? ['외 ' + (checklist.missing.length - 3) + '과목'] : []),
    ...checklist.groups.filter(group => group.remaining).map(group => group.label + ' 중 ' + group.remaining + '과목'),
  ].join(' · ')
  const allReady = eligible && !audit.departmentReview
  const status = !splitReady ? majorStatus === 'loading' ? '입학연도별 전공 이수 기준을 확인하고 있어요' : '전공 이수 기준을 다시 불러와 주세요'
    : additionalMajors.some(item => item.selection?.blocked) ? '다전공·부전공 선발 조건을 확인하세요'
    : primary.missingMultiple ? requirement.department + ' · 다전공 이수가 필수예요'
    : electiveReview ? '초과 전필의 전선 인정 여부를 확인하세요'
    : !baseCreditReady ? '졸업까지 필요한 학점을 확인하세요'
    : split && checklist.remaining ? '학점과 별도로 요람 지정 과목을 확인하세요'
    : showPrimaryList && checklist.remaining ? '주전공 필수 과목을 확인하세요'
    : !additionalReady ? '다전공·부전공 학점을 확인하세요'
    : !additionalCoursesReady ? '학점 충족 · 추가 전공의 전필을 확인하세요'
    : eligible && audit.departmentReview ? '학점 충족 · 학과별 졸업요건 확인 필요'
    : allReady ? '확인 가능한 이수 기준 충족' : '학점 충족 · 세부 요건 확인 필요'
  const majorSource = handbookPages.length ? `요람 ${handbookPages.join(', ')}쪽`
    : requiredMajorCourses.length ? '개설자료 · 참고용' : '이수 기준'
  const source = handbookSources[admissionYear]
  const medical = medicine ? source.medicine : undefined
  const gridFor = (check?: AdditionalCourseCheck) => {
    const { completedMajorIds, findSubject } = check ?? audit
    const category = check?.category ?? 'major'
    const prefix = check ? categoryLabels[category] + ' ' : primary.showPrimary ? '주전공 ' : ''
    const ungraded = new Map(courses.filter(item => !item.grade && item.category === category && ['전필', '전선'].includes(item.detail))
      .sort((a, b) => compareAcademicTerms(a.term, b.term)).map(item => [findSubject(item)?.id, item]))
    return (items: typeof requiredMajorCourses) => <div className="required-course-grid">
      {items.map((course) => {
        const completed = completedMajorIds.has(course.id)
        const planned = ungraded.get(course.id)
        return (
          <span className={completed ? 'is-completed' : ''} key={course.id}>
            <i>{completed ? <Check size={15} aria-hidden="true"/> : <Minus size={14} aria-hidden="true"/>}</i>
            <span>{course.name}<small>{course.id}{course.gradeYear > 0 && ' · ' + course.gradeYear + '학년'}{(check || primary.category || guidance) && course.credits && ' · ' + course.credits + '학점'}</small>
              {!check && split?.accepted?.original === course.id && <small>대체 이수 · {split.accepted.name}</small>}
              {!check && guidance?.renamed?.filter(c => c.original === course.id).map(c =>
                <small key={c.code}>변경명 · {c.name} ({c.code})</small>)}
            </span>
            {!completed && (planned
              ? <button type="button" aria-label={prefix + course.name + ' 성적 입력'} onClick={() => onEnterGrade(planned)}>성적 입력</button>
              : <button type="button" aria-label={prefix + course.name + ' 개설 강의 검색'} onClick={() => onSearch(course.id, check?.category)}>검색</button>)}
          </span>
        )
      })}
    </div>
  }
  const courseGrid = gridFor()
  const medicalGrid = (items: typeof requiredMajorCourses) => {
    const pre = items.filter(item => !item.id.startsWith('BUCA'))
    const clinical = items.filter(item => item.id.startsWith('BUCA'))
    return <>
      {pre.length > 0 && <><h4>의예과 · {medical?.pre}학점</h4>{courseGrid(pre)}</>}
      {clinical.length > 0 && <><h4>의학과 · {medical?.clinical}학점</h4>{courseGrid(clinical)}</>}
    </>
  }
  const areaMinimum = areas.reduce((sum, area) => sum + area.target, 0)

  return (
    <div className="graduation-view">
      {profile}
      <TransferCredits />

      <section className={`graduation-status-card${allReady ? ' is-ready' : ''}`}>
        <span>{status}</span>
        <div><strong>{totalCredits}</strong><small> / {requirement.graduation}학점</small></div>
        <div className="graduation-status-track"><span style={{ width: `${Math.min(100, Math.round((totalCredits / requirement.graduation) * 100))}%` }} /></div>
        {primary.showPrimary && <p aria-live="polite">{primaryCreditText(primary)}</p>}
        {primary.showPrimary && splitReady && (
          <button type="button" className="primary-course-shortcut" onClick={() => {
            primarySection.current?.focus({ preventScroll: true })
            primarySection.current?.scrollIntoView({ block: 'start' })
          }}>
            <span aria-live="polite">주전공 {primaryCourseText(primary)}</span>
            <ChevronDown size={16} aria-hidden="true"/>
            {checklist.verified && preview && <span className="primary-course-preview">{preview}</span>}
          </button>
        )}
      </section>

      {transfer && <p className="graduation-notice">전적대 {transfer.total} + 본교 {campusCredits}학점 · 졸업 총학점까지 {Math.max(0, requirement.graduation - totalCredits)}학점 남음<br />교양 전체 이수 인정 · 교양 학점을 총계에 중복해서 더하지 않습니다.</p>}
      <a className="graduation-source" href={source.url} target="_blank" rel="noopener noreferrer">
        {admissionYear}학년도 원본 요람 · 학점표 {source.page}{admissionYear === 2017 && '–504'}쪽 <ArrowUpRight size={15} aria-hidden="true"/>
      </a>
      <button type="button" className="graduation-ask" onClick={() =>
        onAsk(admissionYear + '학년도 ' + requirement.department + (transfer ? ' ' + transfer.kind + '생의' : ' 입학생의') + ' 졸업요건 중 학점 외에 확인해야 할 조건을 요람 근거와 함께 알려줘.')
      }>AI 선배에게 추가 요건 질문하기 <ArrowUpRight size={15} aria-hidden="true"/></button>
      {medical && <p className="graduation-notice">의예과 {medical.pre}학점과 의학과 {medical.clinical}학점, 교양 {requirement.liberal}학점을 합한 6년 기준입니다. 과정별 진급 및 최신 졸업 기준은 의과대학에 확인해 주세요.</p>}

      <section className="additional-programs" aria-label="다전공·부전공 이수 현황">
        <h3>다전공·부전공</h3>
        {graduation.updates ? <div className="program-update-status">
          <span>요람·학과 공지 확인 {new Date(graduation.updates.checkedAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})}</span>
          {graduation.updates.problems.length > 0 && <details>
            <summary>일부 자료는 이전 기준을 유지해요</summary>
            <p>{graduation.updates.problems.join(', ')}</p>
          </details>}
        </div> : <p>앱에 저장된 요람과 학과 공지를 적용하고 있어요.</p>}
        <p>선발 연도와 학과를 선택하면 주전공과 추가 전공의 남은 학점과 전필을 함께 확인할 수 있어요.</p>
        {audit.overlaps.size > 0 && <div className="program-restriction">
          <strong>동일 과목명 · 졸업 학점 중복 제외</strong>
          {Array.from(audit.overlaps, ([course, { kept, source }]) => <p key={course.id}>
            {course.name} · {categoryLabels[kept.category]}에 반영하고 {categoryLabels[course.category]} {course.credits}학점은 제외했어요.{' '}
            <a className="graduation-source" href={source.url} target="_blank" rel="noopener noreferrer">{source.title} ↗</a>
          </p>)}
        </div>}
        <DepartmentNotices label="주전공" notices={primary.notices} onSearch={code => onSearch(code)} />
        {additionalMajors.map(major => {
          const taken = new Set(selectedMajors)
          if (major.program) taken.delete(normalizeDepartment(major.program.department))
          taken.add(normalizeDepartment(requirement.department))
          return <AdditionalMajorFields key={major.category} major={major} defaultYear={admissionYear}
            taken={taken} onChange={onAdditionalChange}>
            <DepartmentNotices label={categoryLabels[major.category]} notices={major.notices}
              onSearch={code => onSearch(code, code.startsWith('BKSA') ? undefined : major.category)} />
            {major.checklist && <AdditionalCourseList check={major.checklist} status={graduation.status}
              retry={graduation.retry} grid={gridFor(major.checklist)} />}
          </AdditionalMajorFields>
        })}
        {additionalMajors.some(major => major.active) && <p>각 구분으로 취득한 과목만 대조합니다. 학과 공지는 표시된 적용 대상과 시기를 확인해 주세요. 대체 인정과 별도 지정 교양은 학과 확인이 필요합니다.</p>}
      </section>

      {repeated.size > 0 && (
        <p className="graduation-notice">재수강 {Array.from(repeated).join(', ')} · 최고 성적 한 건만 반영했어요.</p>
      )}

      <div className="graduation-progress-list">
        <ProgressItem label={audit.overlaps.size ? '졸업 인정 학점' : '전체 취득 학점'} current={totalCredits} target={requirement.graduation} featured />
        <ProgressItem label="주전공 전체" current={majorTotal} target={majorTarget} featured={primary.showPrimary}>
          {primary.showPrimary && <div className="primary-major-details">
            {splitReady && <strong>전필 {majorRequired}학점 · 전선 {majorElective}학점</strong>}
            <p>{primary.explanation}</p>
            {primary.source && <a className="graduation-source" href={primary.source.url} target="_blank" rel="noopener noreferrer">
              {primary.source.title} <ArrowUpRight size={13} aria-hidden="true"/>
            </a>}
          </div>}
        </ProgressItem>
        {!primary.combined && <>
          <ProgressItem label="전공필수" current={splitReady ? majorRequired : null} target={primary.requiredTarget}
            note={split && !split.met ? '공통·학과별 기준 확인' : undefined} />
          <ProgressItem label="전공선택" current={splitReady ? majorElective : null} target={primary.electiveTarget}
            note={electiveReview ? '초과 전필 인정 확인' : undefined} />
        </>}
        {!transfer && <ProgressItem label="교양 전체" current={liberalTotal} target={requirement.liberal} />}
        {areas.map((area) => <ProgressItem key={area.key} label={area.label} current={area.current} target={area.target} />)}
      </div>

      <section className="required-course-section" ref={primarySection} tabIndex={-1} aria-label="주전공 필수 과목">
        <div className="required-course-title">
          {primary.showPrimary ? <>
            <div>
              <strong>주전공 · {requirement.department}</strong>
              <span>{admissionYear}학년도 {transfer ? '교육과정' : '입학'} · {primary.mandatory ? '다전공 필수' : primary.category && !primary.rules[primary.category]?.selection?.blocked ? categoryLabels[primary.category] + ' 기준' : '주전공 기준'}</span>
            </div>
            <b aria-live="polite">{splitReady ? primaryCourseText(primary) : majorStatus === 'loading' ? '확인 중' : '확인 필요'}</b>
          </> : <>
            <div><strong>{choices.some((group) => group.elective) ? '전공필수 및 필수 선택군' : '전공필수 과목'}</strong><span>{admissionYear}학년도 {majorSource}</span></div>
            {needsMajors && (
              <b>{requiredMajorCourses.length ? reviewNote && !split ? '참고용' : `${completedCount} / ${majorCount}` : majorStatus === 'loading' ? '확인 중' : '확인 필요'}</b>
            )}
          </>}
        </div>
        {primary.showPrimary && needsMajors && <div className="primary-course-policy">
          <p>{primary.mandatory || primary.review ? primary.explanation
            : checklist.exceedsTarget ? '주전공 전필 학점이 다전공 시의 주전공 최저학점보다 많아요. 학과에 필수 과목의 인정 범위를 확인해 주세요.'
            : primary.combined ? '다전공을 이수해도 주전공의 지정 과목은 이수해야 해요. 전필 학점은 주전공 ' + majorTarget + '학점에 포함돼요.'
            : '부전공을 선택해도 주전공의 필수 과목은 그대로예요.'}</p>
          {Boolean(transfer?.required) && <p>전적대 인정 학점만으로는 개별 과목을 확인할 수 없어 본교 이수 내역만 대조했어요.</p>}
          <a className="graduation-source" href={source.url} target="_blank" rel="noopener noreferrer">
            {admissionYear}학년도 요람 {handbookPages.length > 0 && '전필표 ' + handbookPages.join(', ') + '쪽 · '}이수 기준 {source.majorCoursesPage}쪽 <ArrowUpRight size={13} aria-hidden="true"/>
          </a>
        </div>}
        {(appliedAsRequired.length > 0 || appliedAsElective.length > 0) && (
          <div className="major-adjustments">
            <strong>{admissionYear}학년도 요람에 따라 계산했어요.</strong>
            {appliedAsRequired.length > 0 && <p>전선 → 전필 · {appliedAsRequired.map(course => course.name).join(', ')}</p>}
            {appliedAsElective.length > 0 && <p>전필 → 전선 · {appliedAsElective.map(course => course.name).join(', ')}</p>}
          </div>
        )}
        {!needsMajors ? (
          <p className="required-course-empty">이 학과의 해당 입학연도 전공필수 최저 학점은 0학점입니다.</p>
        ) : majorStatus === 'failed' ? (
          <p className="required-course-empty" role="alert">
            전공필수 과목을 불러오지 못했어요.{' '}
            <button type="button" onClick={graduation.retry}>다시 시도</button>
          </p>
        ) : majorStatus === 'loading' ? (
          <p className="required-course-empty">입학연도와 학과에 맞는 전공필수를 불러오고 있어요.</p>
        ) : requiredMajorCourses.length ? (
          <>
            {reviewNote && <p className="graduation-notice">{reviewNote}</p>}
            {showPrimaryList ? (
              <MajorCourseList check={checklist} grid={medical ? medicalGrid : courseGrid} />
            ) : guidance && split ? <>
              <div className="department-note">
                <strong>학과 공지와 이수구분 안내</strong>
                {electiveReview && <p>전공 총학점은 채웠어요. 전필 초과분 중 {primary.electiveTarget - majorElective}학점이 전선으로 인정되는지 확인해 주세요. 자동으로 옮기지 않았어요.</p>}
                {appliedAsRequired.length > 0 && <p>전선으로 이수한 과목은 예상치에 반영했어요. 학교 성적표의 이수구분 변경은 별도 신청이 필요해요.</p>}
                <p>{guidance.summary}</p>
                {split.creditOnly && <p>생리학1은 전필 학점에만 포함했어요. 기존 생리학은 대체 확인 전까지 미이수로 표시해요.</p>}
                {split.alternatives.length > 0 && !split.accepted && <div>
                  <h4>바이오융합기초실험 대체 · 1과목</h4>
                  {split.alternatives.map(item => <button type="button" key={item.code} onClick={() => onSearch(item.code)}>
                    {item.name}{item.course ? ' · 이수구분 변경 확인' : ' 검색'} <ArrowUpRight size={15} aria-hidden="true"/>
                  </button>)}
                  <p>학과에서 변경을 승인한 뒤 해당 과목을 전필로 입력하면 공통 과목으로 한 번만 계산해요.</p>
                </div>}
                {guidance.routes?.map(route => <div key={route.title}>
                  <h4>{route.title} · 관련 과목</h4>
                  {route.subjects.map(([code,name]) => <button key={code} type="button" onClick={() => onSearch(code)}>
                    {majorCourses.some(c => c.subjectCode === code) ? <Check size={15} aria-hidden="true"/> : null}{name} <ArrowUpRight size={15} aria-hidden="true"/>
                  </button>)}
                </div>)}
                <details>
                  <summary>학칙과 학과 공지 확인</summary>
                  {[{title:'학칙시행세칙 Ⅰ 제2조·제30조',url:creditRuleUrl}, guidance, ...guidance.sources].map(link =>
                    <div key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.title} <ArrowUpRight size={15} aria-hidden="true"/></a></div>)}
                </details>
              </div>
              <h4>공통 전필 · {split.common} / {guidance.commonCredits}학점</h4>
              {courseGrid(fixed.filter(item => guidance.commonIds.includes(item.id)))}
              <h4>학과 지정 과목 · {split.department}{guidance.departmentCredits > 0 ? ' / ' + guidance.departmentCredits + '학점' : '학점 이수'}</h4>
              {courseGrid(fixed.filter(item => !guidance.commonIds.includes(item.id)))}
            </> : medical ? medicalGrid(fixed) : courseGrid(fixed)}
            {!showPrimaryList && choices.map((group) => (
              <div key={group.label}>
                <h4>{group.label} · {group.items.length}과목 중 {group.count}과목 선택 ({group.completed}/{group.count})</h4>
                {courseGrid(group.items)}
              </div>
            ))}
            {choices.length > 0 && <p className="graduation-notice">{choices[0].elective
              ? '선택군 이수 학점은 전공선택에 반영합니다.'
              : '선택 기준을 채우는 과목만 전공필수에 반영하고 나머지는 전공선택으로 계산합니다.'}</p>}
          </>
        ) : (
          <p className="required-course-empty">{!primary.combined && '전공필수 ' + requirement.majorRequired + '학점이 필요해요. '}과목표가 없어 해당 입학연도 학사요람에서 확인해 주세요.</p>
        )}
        {certificate && <p className="graduation-notice">{certificate.name} 과목은 자격증 취득·제출 조건도 확인해 주세요.</p>}
        {!handbookPages.length && requiredMajorCourses.length > 0 && (
          <p className="graduation-notice">해당 연도에 개설된 전필 과목입니다. 입학 당시 필수과목과 다를 수 있어 최종 충족 판정은 보류합니다.</p>
        )}
      </section>

      {!transfer && <section className="liberal-curriculum-section">
        <div className="required-course-title">
          <div><strong>교양 영역별 이수기준</strong><span>{admissionYear}학년도 요람 기준</span></div>
          <b>{liberalTotal} / {requirement.liberal}</b>
        </div>
        {requirement.liberal > areaMinimum && (
          <p className="graduation-notice">영역별 최저 학점 합계 {areaMinimum}학점 외에 교양 {requirement.liberal - areaMinimum}학점을 더 이수해야 합니다.</p>
        )}
        <div className="liberal-curriculum-grid">
          {areas.map((area) => {
            const { current, target, completed } = area
            return (
              <article className={completed ? 'is-completed' : ''} key={area.key}>
                <div className="liberal-area-heading">
                  <span><i>{completed ? <Check size={15} aria-hidden="true"/> : area.label.slice(0, 1)}</i><strong>{area.label}</strong></span>
                  <b>{current}<small> / {target}학점</small></b>
                </div>
                <div className="liberal-area-track"><span style={{ width: `${target ? Math.min(100, Math.round((current / target) * 100)) : 100}%` }} /></div>
                <p>{area.description}</p>
                <div className="liberal-area-criteria">
                  {area.criteria.map((criterion) => (
                    <span className={criterion.completed ? 'is-completed' : ''} key={criterion.label}>
                      <strong>{criterion.label}</strong>
                      <b>{criterion.credits} / {criterion.minimumCredits}학점</b>
                      {criterion.note && <small>{criterion.note}</small>}
                      {criterion.groups.map((group) => (
                        <em className={group.completed ? 'is-completed' : ''} key={group.label}>
                          <i>{group.completed ? <Check size={15} aria-hidden="true"/> : <Minus size={14} aria-hidden="true"/>}</i>{group.label}
                        </em>
                      ))}
                    </span>
                  ))}
                </div>
                <div className="liberal-area-tags">
                  {area.key === 'advanced' && <span className="is-rule">현재 {area.completedCount}개 영역 이수</span>}
                  {area.highlights.map((highlight) => <span className="is-rule" key={highlight}>{highlight}</span>)}
                </div>
              </article>
            )
          })}
        </div>
      </section>}

      <p className="graduation-notice">P는 취득 학점에 포함하고 F와 미입력 과목은 제외합니다. 대체과목 인정과 최종 졸업 여부는 학과와 학사지원팀에 확인해 주세요.</p>
    </div>
  )
}

export default GraduationProgress
