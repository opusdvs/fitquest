import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
} from 'react'
import './dialog.css'

const focusableSelector =
  'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]'

function keepTabInDialog(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab' || event.defaultPrevented) return

  const dialog = event.currentTarget
  const focusable = Array.from(
    dialog.querySelectorAll<HTMLElement>(focusableSelector),
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled') &&
      !element.closest('[inert]') &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility === 'visible',
  )
  const first = focusable[0]
  const last = focusable.at(-1)
  const active = dialog.ownerDocument.activeElement

  if (!first || !last) {
    event.preventDefault()
    return
  }

  if (
    event.shiftKey ? active === first || active === dialog : active === last
  ) {
    event.preventDefault()
    const target = event.shiftKey ? last : first
    target.focus()
  }
}

type DialogProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  hideTitle?: boolean
  children?: ReactNode
  actions?: ReactNode
  layout?: 'compact' | 'wide'
  initialFocusRef?: RefObject<HTMLElement | null>
  closeOnEscape?: boolean
}

export function Dialog({
  open,
  onClose,
  title,
  hideTitle = false,
  children,
  actions,
  layout = 'compact',
  initialFocusRef,
  closeOnEscape = true,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [])

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || dialog.open === open) return

    if (!open) {
      dialog.close()
      return
    }

    dialog.showModal()
    const initialFocus = initialFocusRef?.current
    if (initialFocus && dialog.contains(initialFocus)) {
      initialFocus.focus({ preventScroll: true })
    }
  }, [open, initialFocusRef])

  return (
    <dialog
      ref={dialogRef}
      className="fq-dialog"
      data-layout={layout}
      aria-labelledby={titleId}
      onKeyDown={keepTabInDialog}
      onCancel={(event) => {
        event.preventDefault()
        if (closeOnEscape) onClose()
      }}
      onClose={(event) => {
        if (open && !event.currentTarget.open) onClose()
      }}
    >
      <div className="fq-dialog__layout">
        <h2 className={hideTitle ? 'fq-dialog__title fq-visually-hidden' : 'fq-dialog__title'} id={titleId}>
          {title}
        </h2>
        {children != null && (
          <div className="fq-dialog__content">{children}</div>
        )}
        {actions != null && <div className="fq-dialog__actions">{actions}</div>}
      </div>
    </dialog>
  )
}
