// Tiny, locally synthesized UI sounds. No files, requests, autoplay, or background music.
// The graph is created only from an explicit user gesture, never on page load.
export type SoundCue = 'tap' | 'page' | 'love' | 'save' | 'photo' | 'soften' | 'read' | 'reveal'

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext }
const priorities: Record<SoundCue, number> = {
  tap: 0,
  page: 1,
  read: 1,
  reveal: 3,
  photo: 2,
  soften: 2,
  love: 3,
  save: 4,
}

export class ScrapbookSounds {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private sources = new Set<AudioScheduledSourceNode>()
  private noise: AudioBuffer | null = null
  private enabled = false
  private lifecycle = 0
  private lastCue = { time: -Infinity, priority: -1 }

  async unlock(): Promise<boolean> {
    const lifecycle = this.lifecycle
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      if (!this.context || this.context.state === 'closed') {
        const Constructor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext
        if (!Constructor) return false
        this.context = new Constructor({ latencyHint: 'interactive' })
        this.master = this.context.createGain()
        this.master.gain.value = 0.16
        const limiter = this.context.createDynamicsCompressor()
        limiter.threshold.value = -18
        limiter.knee.value = 10
        limiter.ratio.value = 4
        this.master.connect(limiter)
        limiter.connect(this.context.destination)
      }
      const context = this.context
      this.enabled = true
      // Resume interrupted mobile contexts too, and never strand the toggle if
      // a browser leaves its activation promise pending indefinitely.
      if (context.state !== 'running')
        await Promise.race([
          context.resume(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('Audio activation timed out.')), 1800)
          }),
        ])
      return lifecycle === this.lifecycle && this.enabled && context.state === 'running'
    } catch {
      if (lifecycle === this.lifecycle) this.mute()
      return false
    } finally {
      clearTimeout(timer)
    }
  }

  mute(): void {
    this.lifecycle++
    this.lastCue = { time: -Infinity, priority: -1 }
    this.enabled = false
    this.stopVoices()
    void this.context?.suspend().catch(() => {})
  }

  pause(): void {
    this.lifecycle++
    this.stopVoices()
    void this.context?.suspend().catch(() => {})
  }

  dispose(): void {
    this.lifecycle++
    this.lastCue = { time: -Infinity, priority: -1 }
    this.enabled = false
    this.stopVoices()
    const context = this.context
    this.context = null
    this.master = null
    this.noise = null
    void context?.close().catch(() => {})
  }

  private stopVoices(): void {
    for (const source of this.sources) {
      try {
        source.stop()
        source.disconnect()
      } catch {
        /* The short sound may already have ended. */
      }
    }
    this.sources.clear()
  }

  private track(source: AudioScheduledSourceNode, gain: GainNode, filter?: BiquadFilterNode): void {
    this.sources.add(source)
    source.onended = () => {
      this.sources.delete(source)
      source.disconnect()
      gain.disconnect()
      filter?.disconnect()
    }
  }

  private note(
    frequency: number,
    delay: number,
    duration: number,
    volume = 0.22,
    endFrequency?: number,
  ): void {
    const context = this.context!
    const start = context.currentTime + delay + 0.008
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(frequency, start)
    if (endFrequency)
      oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    oscillator.connect(gain)
    gain.connect(this.master!)
    this.track(oscillator, gain)
    oscillator.start(start)
    oscillator.stop(start + duration + 0.02)
  }

  // A quiet upper partial gives these tiny chimes a music-box/bell quality
  // instead of a bare electronic beep. Every voice still has a bounded tail.
  private bell(frequency: number, delay: number, duration: number, volume: number): void {
    this.note(frequency, delay, duration, volume)
    this.note(frequency * 2, delay + 0.005, duration * 0.65, volume * 0.11)
  }

  private rustle(delay: number, duration: number, volume: number, frequency: number): void {
    const context = this.context!
    if (!this.noise) {
      this.noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.24), context.sampleRate)
      const samples = this.noise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    }
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    const start = context.currentTime + delay + 0.008
    source.buffer = this.noise
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = 0.65
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(this.master!)
    this.track(source, gain, filter)
    source.start(start)
    source.stop(start + duration + 0.01)
  }

  play(cue: SoundCue): void {
    if (
      !this.enabled ||
      !this.context ||
      !this.master ||
      this.context.state !== 'running' ||
      document.visibilityState !== 'visible'
    )
      return
    // Keep videos in charge of the soundtrack, including user-uploaded ones.
    if (
      [...document.querySelectorAll<HTMLMediaElement>('video, audio')].some(
        (media) => !media.paused && !media.ended,
      )
    )
      return
    const now = performance.now()
    if (now - this.lastCue.time < 90 && priorities[cue] <= this.lastCue.priority) return
    if (this.sources.size > 20) this.stopVoices()
    this.lastCue = { time: now, priority: priorities[cue] }
    try {
      switch (cue) {
        case 'tap':
          // A little bubble, never a keyboard/typing sound.
          this.note(720, 0, 0.065, 0.12, 1080)
          this.note(1440, 0.018, 0.05, 0.025)
          break
        case 'page':
          this.rustle(0, 0.13, 0.13, 1050)
          this.note(440, 0.02, 0.085, 0.06, 660)
          this.note(880, 0.065, 0.09, 0.035)
          break
        case 'read':
          this.rustle(0, 0.17, 0.12, 950)
          this.bell(659.25, 0.035, 0.2, 0.1)
          this.bell(987.77, 0.115, 0.24, 0.055)
          break
        case 'photo':
          this.rustle(0, 0.03, 0.22, 1800)
          this.rustle(0.065, 0.05, 0.12, 1000)
          this.bell(1318.51, 0.09, 0.15, 0.035)
          break
        case 'soften':
          this.note(660, 0, 0.12, 0.1, 440)
          this.note(330, 0.045, 0.14, 0.045)
          break
        case 'love':
          this.note(587.33, 0, 0.12, 0.18, 739.99)
          this.note(739.99, 0.085, 0.14, 0.15, 880)
          this.bell(1174.66, 0.17, 0.28, 0.09)
          break
        case 'reveal':
          this.bell(783.99, 0, 0.2, 0.11)
          this.bell(1174.66, 0.075, 0.25, 0.09)
          this.bell(1567.98, 0.15, 0.3, 0.045)
          break
        case 'save':
          this.bell(523.25, 0, 0.22, 0.19)
          this.bell(659.25, 0.085, 0.24, 0.16)
          this.bell(783.99, 0.17, 0.27, 0.14)
          this.bell(1046.5, 0.27, 0.36, 0.09)
          break
      }
    } catch {
      /* Feedback must never interrupt a memory, a video, or a save. */
    }
  }
}
