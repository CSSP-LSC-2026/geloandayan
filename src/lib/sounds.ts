// Tiny, locally synthesized UI sounds. No files, requests, autoplay, or music.
// The graph is created only from an explicit user gesture, never on page load.
export type SoundCue = 'tap' | 'page' | 'love' | 'save' | 'photo' | 'soften'

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext }
const priorities: Record<SoundCue, number> = {
  tap: 0,
  page: 1,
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
    if (this.sources.size > 12) this.stopVoices()
    this.lastCue = { time: now, priority: priorities[cue] }
    try {
      switch (cue) {
        case 'tap':
          this.note(640, 0, 0.055, 0.17, 410)
          break
        case 'page':
          this.rustle(0, 0.15, 0.3, 1550)
          this.note(490, 0.025, 0.085, 0.07, 620)
          break
        case 'photo':
          this.rustle(0, 0.034, 0.4, 2300)
          this.rustle(0.065, 0.055, 0.24, 1200)
          break
        case 'soften':
          this.note(570, 0, 0.14, 0.19, 320)
          break
        case 'love':
          this.note(659.25, 0, 0.19, 0.24)
          this.note(783.99, 0.075, 0.2, 0.21)
          this.note(987.77, 0.15, 0.25, 0.16)
          break
        case 'save':
          this.note(523.25, 0, 0.24, 0.22)
          this.note(659.25, 0.09, 0.25, 0.21)
          this.note(783.99, 0.18, 0.28, 0.19)
          this.note(1046.5, 0.29, 0.36, 0.14)
          break
      }
    } catch {
      /* Feedback must never interrupt a memory, a video, or a save. */
    }
  }
}
