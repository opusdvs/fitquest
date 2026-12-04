import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button, Icon, IconButton, Notice } from '../../shared/ui'
import type { DraftExercise, Errors, SetInput } from './model'

type Props = {
  item: DraftExercise
  path: string
  errors: Errors
  onSelectSet: (key?: string) => void
  onReplace: () => void
  onRemove: () => void
  children: ReactNode
}

function setValues(type: DraftExercise['type'], set: SetInput) {
  function withUnit(raw: string, unit: string) {
    return raw ? `${raw.replace('.', ',')} ${unit}` : '—'
  }
  if (type === 'strength') return [withUnit(set.weight, 'кг'), withUnit(set.repetitions, 'повт.')]
  const duration = set.minutes || set.seconds
    ? `${set.minutes || '0'}:${(set.seconds || '0').padStart(2, '0')}`
    : '—'
  return [duration, withUnit(set.distance, 'км')]
}

export function ExerciseCard({ item, path, errors, onSelectSet, onReplace, onRemove, children }: Props) {
  const id = useId()
  const [actionsOpen, setActionsOpen] = useState(false)
  const actions = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const error = errors[path] || errors[`${path}/exerciseId`] || errors[`${path}/id`] || errors[`${path}/sets`]
  function closeActions() {
    setActionsOpen(false)
    trigger.current?.focus()
  }

  useEffect(() => {
    if (!actionsOpen) return
    function dismiss(event: Event) {
      if (event.target instanceof Node && !actions.current?.contains(event.target)) setActionsOpen(false)
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setActionsOpen(false)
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
  }, [actionsOpen])

  return <section className="workout-editor__panel exercise-card" data-exercise-key={item.key}
    aria-labelledby={`${id}-name`}>
    <div className="exercise-card__header">
      <span className="exercise-card__thumbnail" aria-hidden="true"><Icon name="dumbbell" /></span>
      <h3 id={`${id}-name`}>{item.name}</h3>
      <IconButton label="Добавить подход" data-add-set={item.key} aria-describedby={`${id}-name`}
        aria-haspopup="dialog" icon={<Icon name="plus" />} onClick={() => onSelectSet()} />
      <div className="exercise-card__actions" ref={actions}>
        <IconButton ref={trigger} label="Действия упражнения" aria-expanded={actionsOpen}
          aria-controls={`${id}-actions`} aria-describedby={`${id}-name`}
          icon={<Icon name="ellipsis-vertical" />} onClick={() => setActionsOpen(!actionsOpen)} />
        <div id={`${id}-actions`} className="exercise-card__popover" hidden={!actionsOpen}>
          <Button tone="text" onClick={() => { closeActions(); onReplace() }}>Заменить упражнение</Button>
          <Button tone="text" onClick={() => { closeActions(); onRemove() }}>Удалить упражнение</Button>
        </div>
      </div>
    </div>
    <div className="exercise-card__content">
      {error && <Notice tone="error" role="alert" tabIndex={-1}>{error}</Notice>}
      {item.sets.length > 0 && <div className="exercise-card__sets">
        {item.sets.map((set, index) => {
          const base = `${path}/sets/${index}`
          const setError = Object.entries(errors).find(([key, message]) => message && (key === base || key.startsWith(`${base}/`)))?.[1]
          const [first, second] = setValues(item.type, set)
          const valuesId = `${id}-set-${set.key}`
          return <div key={set.key} className="exercise-card__column">
            <button type="button" className="exercise-card__set" data-set-key={set.key}
              aria-label={`Подход №${index + 1}: ${item.name}`} aria-haspopup="dialog"
              aria-invalid={setError ? true : undefined}
              aria-describedby={setError ? `${valuesId} ${valuesId}-error` : valuesId}
              onClick={() => onSelectSet(set.key)}>
              <span id={valuesId}><strong>{first}</strong><span>{second}</span></span>
            </button>
            {setError && <p className="workout-editor__error-summary" id={`${valuesId}-error`}>{setError}</p>}
          </div>
        })}
      </div>}
      {children}
    </div>
  </section>
}
