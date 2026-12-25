export type AppTab = 'home' | 'schedule' | 'assistant' | 'map'

export type ScheduleView = 'course' | 'grades' | 'graduation'
export type Navigate = (destination: { tab: 'assistant'; draft: string }) => void
