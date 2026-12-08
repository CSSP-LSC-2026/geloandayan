import { createContext, useContext, useSyncExternalStore } from 'react'
import type { SoundCue } from './sounds'

export interface FeedbackPoint {
  x: number
  y: number
}
export type Celebration = 'love' | 'save'
export interface DelightSettings {
  sound: boolean
  motion: boolean
}
export const DELIGHT_KEY = 'gelo-ayan-delight-v1'

export interface DelightContextValue {
  soundEnabled: boolean
  motionEnabled: boolean
  systemReducedMotion: boolean
  soundBusy: boolean
  soundUnavailable: boolean
  soundMessage: string
  toggleSound: () => Promise<void>
  toggleMotion: () => void
  play: (cue: SoundCue) => void
  celebrate: (kind: Celebration, point?: FeedbackPoint) => void
}

export const DelightContext = createContext<DelightContextValue | null>(null)
export function useDelight(): DelightContextValue {
  const context = useContext(DelightContext)
  if (!context) throw new Error('Scrapbook feedback needs its provider.')
  return context
}

export function readDelightSettings(): DelightSettings {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DELIGHT_KEY) || 'null')
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const saved = raw as Record<string, unknown>
      return { sound: saved.sound === true, motion: saved.motion !== false }
    }
  } catch {
    /* Preferences are optional, even with blocked browser storage. */
  }
  return { sound: false, motion: true }
}

export function feedbackPoint(element: Element | null = document.activeElement): FeedbackPoint {
  if (element instanceof HTMLElement && element !== document.body && element.isConnected) {
    const bounds = element.getBoundingClientRect()
    return {
      x: Math.max(24, Math.min(innerWidth - 24, bounds.left + bounds.width / 2)),
      y: Math.max(28, Math.min(innerHeight - 28, bounds.top + bounds.height / 2)),
    }
  }
  return { x: innerWidth / 2, y: Math.min(innerHeight * 0.42, 340) }
}

// Motion's hook captures only the initial setting; subscribe ourselves so an
// accessibility change also stops already-running decorative effects.
function subscribeToReducedMotion(update: () => void): () => void {
  const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  query?.addEventListener('change', update)
  return () => query?.removeEventListener('change', update)
}
export function useSystemReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true,
    () => true,
  )
}
