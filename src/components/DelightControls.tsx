import { Accessibility, LoaderCircle, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { useId } from 'react'
import { useDelight } from '../lib/delight'

export default function DelightControls({ compact = false }: { compact?: boolean }) {
  const descriptionId = useId()
  const motionDescriptionId = useId()
  const {
    soundEnabled,
    motionEnabled,
    systemReducedMotion,
    soundBusy,
    soundUnavailable,
    soundMessage,
    toggleSound,
    toggleMotion,
    play,
  } = useDelight()
  return (
    <div className={`delight-controls ${compact ? 'delight-controls-compact' : ''}`}>
      {!compact && (
        <p className="delight-controls-note font-note">
          <Sparkles size={13} aria-hidden="true" />a little extra happy
        </p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-sound="handled"
          aria-label="Sound effects"
          aria-pressed={soundEnabled}
          aria-describedby={descriptionId}
          disabled={soundBusy}
          onClick={() => void toggleSound()}
          title={
            soundUnavailable
              ? 'Tap to try enabling sounds again'
              : soundEnabled
                ? 'Mute the little sound effects'
                : 'Turn on soft sound effects'
          }
          className={`delight-toggle ${soundEnabled ? 'is-on' : ''}`}
        >
          {soundBusy ? (
            <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
          ) : soundEnabled ? (
            <Volume2 size={14} aria-hidden="true" />
          ) : (
            <VolumeX size={14} aria-hidden="true" />
          )}
          <span>{soundEnabled ? 'Sound on' : 'Sound off'}</span>
          <span className="delight-toggle-light" aria-hidden="true" />
        </button>
        {soundEnabled && !compact && (
          <button
            type="button"
            data-sound="handled"
            aria-label="Preview cute sound"
            title="Try a tiny music-box chime"
            onClick={() => play('reveal')}
            className="delight-toggle delight-sample"
          >
            <Sparkles size={14} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          aria-label="Playful animations"
          aria-pressed={motionEnabled}
          disabled={systemReducedMotion}
          aria-describedby={motionDescriptionId}
          onClick={toggleMotion}
          title={
            systemReducedMotion
              ? 'Following your device’s reduced-motion setting'
              : motionEnabled
                ? 'Pause the playful animations'
                : 'Bring back the playful animations'
          }
          className={`delight-toggle ${motionEnabled ? 'is-on' : ''}`}
        >
          {motionEnabled ? (
            <Sparkles size={14} aria-hidden="true" />
          ) : (
            <Accessibility size={14} aria-hidden="true" />
          )}
          <span>
            {systemReducedMotion
              ? 'Motion reduced'
              : motionEnabled
                ? 'Animations on'
                : 'Animations off'}
          </span>
        </button>
      </div>
      <span id={descriptionId} className="sr-only">
        Optional, low-volume bubble pops, soft paper rustles, and tiny music-box chimes. No
        background music. Sounds wait for your interaction and stay quiet while a video is playing.
      </span>
      <span id={motionDescriptionId} className="sr-only">
        {systemReducedMotion
          ? 'Animations are reduced to follow your device’s accessibility setting.'
          : 'Pause or play the decorative animations. This preference stays on this device.'}
      </span>
      <output className={soundUnavailable ? 'delight-feedback-error' : 'sr-only'}>
        {soundMessage}
      </output>
    </div>
  )
}
