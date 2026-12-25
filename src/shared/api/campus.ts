import { createContext, useContext, useState } from 'react'
import { curriculumKey, storedCurriculum, type Curriculum } from '../../features/schedule/utils/curriculum'

export type Transfer = { kind: '일반편입' | '학사편입'; total: number; required: number; elective: number; designated: string }

export function useScheduleSettings(userId: number) {
  const [curriculum, setCurriculum] = useState(() => storedCurriculum(userId))
  const transferKey = 'kustom-transfer-v1-' + userId
  const [transfer, setTransfer] = useState<Transfer | null>(() => {
    try { return JSON.parse(localStorage.getItem(transferKey) ?? 'null') }
    catch { return null }
  })
  async function updateCurriculum(next: Curriculum) {
    const saved = JSON.stringify(next)
    localStorage.setItem(curriculumKey(userId), saved)
    setCurriculum(JSON.parse(saved))
  }
  async function saveTransfer(next: Transfer | null) {
    if (next) localStorage.setItem(transferKey, JSON.stringify(next))
    else localStorage.removeItem(transferKey)
    setTransfer(next)
  }
  return { curriculum, transfer, updateCurriculum, saveTransfer }
}

export const CampusContext = createContext<ReturnType<typeof useScheduleSettings> | null>(null)

export function useCampus() {
  const settings = useContext(CampusContext)
  if (!settings) throw Error('Missing schedule settings')
  return settings
}
