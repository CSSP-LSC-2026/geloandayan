import { Heart, Sparkle } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  DELIGHT_KEY,
  DelightContext,
  feedbackPoint,
  readDelightSettings,
  useSystemReducedMotion,
} from '../lib/delight'
import type { Celebration, FeedbackPoint } from '../lib/delight'
import { ScrapbookSounds } from '../lib/sounds'
import type { SoundCue } from '../lib/sounds'

interface Burst {
  id: number
  kind: Celebration
  point: FeedbackPoint
  host: HTMLElement
}
const COLORS = ['#cc657e', '#bd8f4b', '#95b19b', '#b5a1ca', '#d98b77']
const CUES: SoundCue[] = ['tap', 'page', 'love', 'save', 'photo', 'soften', 'read', 'reveal']

export default function DelightProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(readDelightSettings)
  // The engine has no AudioContext until an opted-in user interacts.
  const [sound] = useState(() => new ScrapbookSounds())
  const [soundBusy, setSoundBusy] = useState(false)
  const [soundUnavailable, setSoundUnavailable] = useState(false)
  const [soundMessage, setSoundMessage] = useState('')
  const [bursts, setBursts] = useState<Burst[]>([])
  const reducedMotion = useSystemReducedMotion()
  const motionEnabled = settings.motion && !reducedMotion
  const motionIsEnabled = useRef(motionEnabled)
  const sequence = useRef(0)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())

  useLayoutEffect(() => {
    motionIsEnabled.current = motionEnabled
    document.documentElement.dataset.playfulMotion = motionEnabled ? 'on' : 'off'
    return () => {
      delete document.documentElement.dataset.playfulMotion
    }
  }, [motionEnabled])
  useEffect(() => {
    try {
      localStorage.setItem(DELIGHT_KEY, JSON.stringify(settings))
    } catch {
      /* Keep preferences for this visit when persistence is blocked. */
    }
  }, [settings])
  useEffect(() => {
    const activeTimers = timers.current
    return () => {
      activeTimers.forEach(clearTimeout)
      activeTimers.clear()
      sound.dispose()
    }
  }, [sound])

  const clearBursts = useCallback(() => {
    timers.current.forEach(clearTimeout)
    timers.current.clear()
    setBursts((current) => (current.length ? [] : current))
  }, [])
  const play = useCallback((cue: SoundCue) => sound.play(cue), [sound])

  useEffect(() => {
    // A remembered sound preference still waits for a real gesture. Pointerup
    // covers touch browsers; click also covers assistive-technology activation.
    const arm = (event: Event) => {
      if (event.isTrusted && settings.sound && document.visibilityState === 'visible')
        void sound.unlock()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') arm(event)
    }
    const click = (event: MouseEvent) => {
      if (!event.isTrusted || event.defaultPrevented || !(event.target instanceof Element)) return
      const button = event.target.closest<HTMLElement>('button, summary')
      if (!button || button.matches(':disabled, [aria-disabled="true"]')) return
      const requested = button.dataset.sound
      if (requested === 'handled') return
      play(CUES.includes(requested as SoundCue) ? (requested as SoundCue) : 'tap')
    }
    const change = (event: Event) => {
      if (!event.isTrusted) return
      if (
        event.target instanceof HTMLSelectElement ||
        (event.target instanceof HTMLInputElement && event.target.type === 'checkbox')
      )
        play('tap')
    }
    const visibility = () => {
      document.documentElement.dataset.pageVisible = String(document.visibilityState === 'visible')
      if (document.visibilityState !== 'visible') {
        sound.pause()
        clearBursts()
      }
    }
    const mediaPlayback = (event: Event) => {
      const media = event.target
      if (media instanceof HTMLMediaElement && !media.paused && !media.ended) sound.pause()
    }
    const leave = () => sound.pause()
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const motionChange = () => {
      if (query.matches) clearBursts()
    }
    document.documentElement.dataset.pageVisible = String(document.visibilityState === 'visible')
    document.addEventListener('pointerdown', arm, true)
    document.addEventListener('pointerup', arm, true)
    document.addEventListener('click', arm, true)
    document.addEventListener('keydown', key, true)
    document.addEventListener('click', click)
    document.addEventListener('change', change)
    document.addEventListener('visibilitychange', visibility)
    document.addEventListener('play', mediaPlayback, true)
    document.addEventListener('volumechange', mediaPlayback, true)
    window.addEventListener('pagehide', leave)
    query.addEventListener('change', motionChange)
    return () => {
      document.removeEventListener('pointerdown', arm, true)
      document.removeEventListener('pointerup', arm, true)
      document.removeEventListener('click', arm, true)
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('click', click)
      document.removeEventListener('change', change)
      document.removeEventListener('visibilitychange', visibility)
      document.removeEventListener('play', mediaPlayback, true)
      document.removeEventListener('volumechange', mediaPlayback, true)
      window.removeEventListener('pagehide', leave)
      query.removeEventListener('change', motionChange)
      delete document.documentElement.dataset.pageVisible
    }
  }, [settings.sound, sound, play, clearBursts])

  const toggleSound = useCallback(async () => {
    if (soundBusy) return
    if (settings.sound) {
      sound.mute()
      setSettings((current) => ({ ...current, sound: false }))
      setSoundMessage('Sound effects off. A quiet little scrapbook.')
      return
    }
    setSoundBusy(true)
    const ready = await sound.unlock()
    if (ready) {
      setSettings((current) => ({ ...current, sound: true }))
      setSoundUnavailable(false)
      setSoundMessage('Sound effects on. Bubble pops, soft paper turns, and tiny music-box chimes.')
      sound.play('love')
    } else {
      sound.mute()
      setSoundUnavailable(true)
      setSoundMessage(
        'Sounds aren’t available right now. Everything else still works — you can tap Sound off to try again.',
      )
    }
    setSoundBusy(false)
  }, [settings.sound, soundBusy, sound])

  const toggleMotion = useCallback(() => {
    if (reducedMotion) return
    clearBursts()
    setSettings((current) => ({ ...current, motion: !current.motion }))
  }, [reducedMotion, clearBursts])

  const celebrate = useCallback(
    (kind: Celebration, point?: FeedbackPoint) => {
      play(kind)
      if (!motionIsEnabled.current || document.visibilityState !== 'visible') return
      // Native dialogs live in the browser's top layer. Render their hearts there
      // too, rather than behind the backdrop. Effects never capture clicks/focus.
      const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]')
      const host = dialogs.item(dialogs.length - 1) ?? document.body
      const id = ++sequence.current
      setBursts((current) => [
        ...current.slice(-2),
        { id, kind, point: point ?? feedbackPoint(), host },
      ])
      const timer = setTimeout(() => {
        setBursts((current) => current.filter((burst) => burst.id !== id))
        timers.current.delete(timer)
      }, 1400)
      timers.current.add(timer)
    },
    [play],
  )

  const value = useMemo(
    () => ({
      soundEnabled: settings.sound,
      motionEnabled,
      systemReducedMotion: reducedMotion,
      soundBusy,
      soundUnavailable,
      soundMessage,
      toggleSound,
      toggleMotion,
      play,
      celebrate,
    }),
    [
      settings.sound,
      motionEnabled,
      reducedMotion,
      soundBusy,
      soundUnavailable,
      soundMessage,
      toggleSound,
      toggleMotion,
      play,
      celebrate,
    ],
  )

  return (
    <DelightContext.Provider value={value}>
      {children}
      {motionEnabled &&
        bursts.map((burst) =>
          createPortal(
            <div className="delight-layer" aria-hidden="true" key={burst.id}>
              <span className="delight-ring" style={{ left: burst.point.x, top: burst.point.y }} />
              {Array.from({ length: burst.kind === 'save' ? 12 : 8 }, (_, index) => {
                const count = burst.kind === 'save' ? 12 : 8
                const angle = Math.PI + (index / (count - 1)) * Math.PI
                const distance = 44 + (index % 4) * 15
                const style = {
                  left: burst.point.x,
                  top: burst.point.y,
                  color: COLORS[index % COLORS.length],
                  '--petal-x': `${Math.cos(angle) * distance}px`,
                  '--petal-y': `${Math.sin(angle) * distance - 24}px`,
                  '--petal-rotation': `${index % 2 ? 24 : -25}deg`,
                  '--petal-delay': `${(index % 3) * 35}ms`,
                } as CSSProperties
                const Icon = burst.kind === 'save' && index % 2 ? Sparkle : Heart
                return (
                  <span key={index} className="delight-petal" style={style}>
                    <Icon size={12 + (index % 3) * 3} fill="currentColor" strokeWidth={1.2} />
                  </span>
                )
              })}
            </div>,
            burst.host,
          ),
        )}
    </DelightContext.Provider>
  )
}
