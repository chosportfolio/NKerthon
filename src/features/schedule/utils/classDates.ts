import type { AcademicTerm, RegularTerm, ScheduleCourse, SeasonalTerm } from '../types/schedule.ts'
import { getCourseMeetings } from './courseMeetings.ts'
import { hasCourseName } from './academicNames.ts'

type Event = {title:string;startDate:string;endDate:string}
const dayMs = 86_400_000
const weekdays = '일월화수목금토'
export const koreaDay = (now: Date) => new Date(now.getTime()+9*3_600_000).toISOString().slice(0,10)
export const shiftDay = (day: string, offset: number) => new Date(Date.parse(day)+offset*dayMs).toISOString().slice(0,10)
export const weekday = (day: string) => weekdays[new Date(day).getUTCDay()]
const covers = (event: Event, day: string) => event.startDate <= day && day <= event.endDate

export function vacationOn(day: string, events: Event[]) {
  return events.find(event => covers(event,day) && /[동하]계\s*방학$/.test(event.title))
}

// Keep the saved regular timetable available for browsing, even during a break.
export function regularTerm(day: string, events: Event[]): RegularTerm {
  const year = Number(day.slice(0,4))
  const month = Number(day.slice(5,7))
  if (month < 3) return `${year-1}-2`
  const second = events.find(e=>e.startDate.startsWith(String(year)) && /2학기\s*개강/.test(e.title))
  return `${year}-${(second ? day >= second.startDate : month >= 9) ? 2 : 1}`
}

function seasonalClassDay(day: string, events: Event[]) {
  if ('토일'.includes(weekday(day)) || /-(12-25|01-01)$/.test(day)) return false
  return !events.some(e=>covers(e,day) && /공휴일|대체휴일|휴업일|휴교일|성탄절|신정|설날|제헌절/.test(e.title))
}

function season(start: string, title: string): SeasonalTerm {
  const winter = title.includes('동계')
  const year = Number(start.slice(0,4)) - (winter && Number(start.slice(5,7)) < 3 ? 1 : 0)
  return `${year}-${winter ? 'winter' : 'summer'}`
}

// KKU 계절수업 안내 (MENU_ID=1320, CONTENTS_NO=10). A published teaching
// period takes precedence over the 16 class days counted from the break.
export function classTerm(day: string, events: Event[]): AcademicTerm | null {
  const vacation = vacationOn(day,events)
  const period = events.find(e=>e.startDate < e.endDate &&
    /[동하]계계절(?:학기|수업)(?:수업|강의)?(?:기간)?$/.test(e.title.replace(/\s/g,'')) &&
    (vacation ? covers(vacation,e.startDate) : covers(e,day)))
  if (period) {
    return covers(period,day) && seasonalClassDay(day,events) ? season(period.startDate,period.title) : null
  }
  if (vacation) {
    if (!seasonalClassDay(day,events)) return null
    let remaining = 16
    for (let current=vacation.startDate;current<day;current=shiftDay(current,1)) {
      if (seasonalClassDay(current,events) && --remaining === 0) return null
    }
    return season(vacation.startDate,vacation.title)
  }
  const first = events.find(e=>e.startDate.startsWith(day.slice(0,4)) && /1학기\s*개강/.test(e.title))
  if (first && day.slice(5,7)>='03' && day<first.startDate) return null
  const regular = regularTerm(day,events)
  // The break may end on Friday several days before the next term starts.
  const breakName = regular.endsWith('-1') ? '하계' : '동계'
  if (events.some(e=>e.startDate.startsWith(regular.slice(0,4)) && e.endDate<day &&
    e.title.replace(/\s/g,'').endsWith(breakName+'방학'))) return null
  return regular
}

// Check the actual date of each occurrence so a Friday never advertises a
// Monday class from a semester that already ended. No guesses while loading.
export function nextClass(courses: ScheduleCourse[], now: Date, events?: Event[]) {
  if (!events?.length) return
  const today = koreaDay(now)
  const minute = Math.floor((now.getTime()-Date.parse(today+'T00:00:00+09:00'))/60_000)
  const minutes = (time:string) => Number(time.slice(0,2))*60+Number(time.slice(3,5))
  const named = courses.filter(c=>hasCourseName(c.name))
  for (let offset=0;offset<=7;offset++) {
    const date = shiftDay(today,offset)
    const term = classTerm(date,events)
    if (!term) continue
    const day = weekday(date)
    const upcoming = named.filter(c=>c.term===term).flatMap(course=>getCourseMeetings(course)
      .filter(m=>m.day===day && (offset>0 || minutes(m.endTime)>minute))
      .map(meeting=>({course,meeting})))
      .sort((a,b)=>a.meeting.startTime.localeCompare(b.meeting.startTime))[0]
    if (upcoming) {
      const left = offset*1440+minutes(upcoming.meeting.startTime)-minute
      return {...upcoming, minutesUntil:Math.max(0,left), inProgress:left<=0}
    }
  }
}
