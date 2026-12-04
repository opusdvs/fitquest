import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Button, Icon, IconButton, Notice } from '../../shared/ui'
import { PreviousExerciseDialog, usePreviousExercise, type ExerciseHistoryProps } from './exercise-history'
import type { ExerciseHistoryEntry } from '../../shared/api'
import type { DraftExercise, Errors, SetInput } from './model'

type Props = {
  item: DraftExercise
  path: string
  errors: Errors
  onSelectSet: (key?: string) => void
  lastExercise: boolean
  history: Omit<ExerciseHistoryProps, 'item'>
  onReplace: () => void
  onRemove: () => void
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

export function ExerciseCard({ item, path, errors, onSelectSet, onReplace, onRemove, lastExercise, history }: Props) {
  const id = useId()
  const [actionsOpen, setActionsOpen] = useState(false)
  const [openEntry, setOpenEntry] = useState<ExerciseHistoryEntry>()
  const previous = usePreviousExercise(history.api, item.exerciseId, history.before, history.excludeWorkoutId)
  const entry = previous.data?.items[0]
  const actions = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popover = useRef<HTMLFieldSetElement>(null)
  const error = errors[path] || errors[`${path}/exerciseId`] || errors[`${path}/id`] || errors[`${path}/sets`]
  function run(action: () => void) {
    setActionsOpen(false)
    trigger.current?.focus()
    action()
  }

  useLayoutEffect(() => {
    if (!actionsOpen) return
    function positionActions() {
      const anchor = actions.current
      const menu = popover.current
      if (!anchor || !menu) return
      const style = getComputedStyle(anchor)
      const header = Number.parseFloat(style.getPropertyValue('--fq-header-actual')) || 0
      const footer = Number.parseFloat(style.getPropertyValue('--fq-bottom-actual')) || 0
      const { top, bottom } = anchor.getBoundingClientRect()
      const above = top - header
      const below = window.innerHeight - bottom - footer
      const openAbove = menu.scrollHeight > below && above > below
      menu.dataset.placement = openAbove ? 'above' : 'below'
      menu.style.maxBlockSize = `calc(${Math.max(0, openAbove ? above : below)}px - var(--fq-space-inline-tight))`
    }
    positionActions()
    window.addEventListener('resize', positionActions)
    return () => window.removeEventListener('resize', positionActions)
  }, [actionsOpen])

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
          aria-controls={actionsOpen ? `${id}-actions` : undefined} aria-describedby={`${id}-name`}
          icon={<Icon name="ellipsis-vertical" />} onClick={() => {
            if (!actionsOpen && previous.isError) void previous.refetch()
            setActionsOpen(!actionsOpen)
          }} />
        {actionsOpen && <fieldset ref={popover} id={`${id}-actions`} className="exercise-card__popover" aria-label="Действия упражнения">
          <Button tone="text" onClick={() => run(onReplace)}>Заменить упражнение</Button>
          <Button tone="text" disabled={lastExercise} aria-describedby={lastExercise ? `${id}-last` : undefined}
            onClick={() => run(onRemove)}>Удалить упражнение</Button>
          {lastExercise && <p className="workout-editor__meta" id={`${id}-last`}>В тренировке должно остаться хотя бы одно упражнение.</p>}
          <Button tone="text" aria-disabled={!entry} aria-haspopup="dialog"
            onClick={() => run(() => setOpenEntry(entry))}>Прошлое выполнение</Button>
        </fieldset>}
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
              aria-labelledby={`${valuesId}-label ${valuesId}`} aria-haspopup="dialog"
              aria-invalid={setError ? true : undefined}
              aria-describedby={setError ? `${valuesId}-error` : undefined}
              onClick={() => onSelectSet(set.key)}>
              <span className="workout-editor__sr-context" id={`${valuesId}-label`}>Подход №{index + 1}: {item.name}</span>
              <span id={valuesId}><strong>{first}</strong><span>{second}</span></span>
            </button>
            {setError && <p className="workout-editor__error-summary" id={`${valuesId}-error`}>{setError}</p>}
          </div>
        })}
      </div>}
    </div>
    {openEntry && <PreviousExerciseDialog {...history} item={item} entry={openEntry} onClose={() => {
      setOpenEntry(undefined)
      trigger.current?.focus()
    }} />}
  </section>
}
