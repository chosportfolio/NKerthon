import { ArrowUpRight, Check } from 'lucide-react'
import type { DepartmentCheck } from '../services/departmentChecks'

type Props = {
  notices: DepartmentCheck[]
  label: string
  onSearch: (code: string) => void
}

export default function DepartmentNotices({ notices, label, onSearch }: Props) {
  if (!notices.length) return null
  return <section className="department-notices" aria-label={label + ' 학과별 이수 조건'}>
    {notices.map(notice => <article key={notice.url+notice.description}>
      <a href={notice.url} target="_blank" rel="noopener noreferrer">
        {notice.title} <ArrowUpRight size={14} aria-hidden="true"/>
      </a>
      <p>{notice.description}</p>
      {notice.routes?.map(route => {
        const count = route.courses.filter(item => item.completed).length
        return <div key={route.title} className="department-route">
          <strong>{route.title} · {count}/{route.courses.length}과목 이수</strong>
          {route.courses.map(item => item.completed
            ? <span key={item.code}><Check size={14} aria-hidden="true"/> {item.name} 이수</span>
            : <button type="button" key={item.code} aria-label={label + ' ' + route.title + ' ' + item.name + ' 검색'}
                onClick={() => onSearch(item.code)}>{item.name} 검색</button>)}
        </div>
      })}
    </article>)}
  </section>
}
