/* oxlint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- Backdrop dismissal supplements the native Escape handler and keyboard-accessible Close button. */
import { X } from 'lucide-react'
import { useDelight } from '../lib/delight'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

interface Props {
  open: boolean
  titleId: string
  dismissible?: boolean
  onClose: () => void
  children: ReactNode
}

export default function Modal({ open, titleId, onClose, children, dismissible = true }: Props) {
  const { play } = useDelight()
  const dismiss = () => {
    if (dismissible) {
      play('page')
      onClose()
    }
  }
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open) {
      const trigger = document.activeElement
      dialog.showModal()
      const previous = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
        dialog.close()
        document.body.style.overflow = previous
        // React can remove a dialog before native focus restoration runs.
        if (trigger instanceof HTMLElement)
          queueMicrotask(() => {
            if (trigger.isConnected) trigger.focus({ preventScroll: true })
          })
      }
    }
    dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="scrapbook-dialog"
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
    >
      <div className="relative overflow-hidden rounded-[1.5rem] bg-paper shadow-2xl">
        {dismissible && (
          <button
            type="button"
            data-sound="handled"
            onClick={dismiss}
            autoFocus
            className="dialog-close"
            aria-label="Close dialog"
          >
            <X size={20} aria-hidden="true" />
          </button>
        )}
        {children}
      </div>
    </dialog>
  )
}
