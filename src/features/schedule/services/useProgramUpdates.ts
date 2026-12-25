import { useEffect, useSyncExternalStore } from 'react'
import { apiUrl } from '../../../shared/api/url'
import { applyProgramFeed, getProgramFeed, subscribePrograms, validProgramFeed } from '../data/programUpdates'

export function useProgramUpdates() {
  return useSyncExternalStore(subscribePrograms,getProgramFeed)
}

export function useProgramSync() {
  useEffect(() => {
    let next = 0
    const cancel = new AbortController()
    async function check() {
      if (document.hidden || Date.now() < next) return
      next = Date.now()+300000
      try {
        const response = await fetch(apiUrl('/api/program-updates'), {
          credentials:'omit', signal:AbortSignal.any([cancel.signal,AbortSignal.timeout(16000)]),
        })
        if (!response.ok) return
        const data: unknown = await response.json()
        if (!validProgramFeed(data)) return
        applyProgramFeed(data)
        next = Date.now()+1800000
      } catch { /* 서버의 마지막 정상 자료 또는 앱에 포함된 기준을 유지한다. */ }
    }
    void check()
    const interval = window.setInterval(check,300000)
    document.addEventListener('visibilitychange',check)
    window.addEventListener('online',check)
    return () => {
      cancel.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange',check)
      window.removeEventListener('online',check)
    }
  },[])
}
