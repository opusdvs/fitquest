import { useEffect, useId, useRef, useState } from 'react'
import { Button, Icon, IconButton } from '../../shared/ui'

export function WorkoutActions({ disabled, onDelete }: { disabled: boolean; onDelete: () => void }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const actions = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    function dismiss(event: Event) {
      if (event.target instanceof Node && !actions.current?.contains(event.target)) setOpen(false)
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  return <div ref={actions} className="exercise-card__actions">
    <IconButton ref={trigger} label="Действия тренировки" icon={<Icon name="ellipsis-vertical" />}
      disabled={disabled} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(!open)} />
    {open && <fieldset id={id} className="exercise-card__popover" aria-label="Действия тренировки">
      <Button tone="text" disabled={disabled} onClick={() => {
        setOpen(false)
        trigger.current?.focus()
        onDelete()
      }}>Удалить тренировку</Button>
    </fieldset>}
  </div>
}
