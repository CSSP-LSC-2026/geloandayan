import { useEffect, useState } from 'react'
import { todayStr } from './prompts'

// Keep the date/edition fresh in an already-open tab. Calendar midnights (rather
// than 24-hour intervals) also handle daylight saving, sleep, and clock changes.
export function useToday(): string {
  const [today, setToday] = useState(todayStr)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const update = () => {
      clearTimeout(timer)
      setToday(todayStr())
      const now = new Date()
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(update, Math.max(1000, midnight.getTime() - now.getTime() + 50))
    }
    const visible = () => {
      if (document.visibilityState === 'visible') update()
    }
    update()
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  return today
}
