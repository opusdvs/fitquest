import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useBlocker } from 'react-router'
import type { ExerciseApi } from '../../entities/exercise'
import type { WorkoutApi } from '../../entities/workout'
import { CreateExerciseDialog } from '../../features/create-exercise'
import { SelectExercise } from '../../features/select-exercise'
import { ApiError, type Exercise, type ReplaceWorkoutInput, type Workout } from '../../shared/api'
import { localFields, offsetAtInstant, resolveLocalTime } from '../../shared/lib/workout-values'
import { Button, ContentState, Dialog, Icon, Notice, Select, TextField } from '../../shared/ui'
import { SetDialog } from './set-dialog'
import { WorkoutActions } from './workout-actions'
import { ExerciseCard } from './exercise-card'
import { type SetInput, changedSetFields, initExercises, newExercise, replaceExercise, validateExercises, type DraftExercise, type Errors } from './model'
import './styles.css'

const dateFormatter = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: 'UTC' })

type Write = {
  revision: number
  input: ReplaceWorkoutInput
  draft: DraftExercise[]
}

type Props = {
  api: WorkoutApi
  exerciseApi: ExerciseApi
  timeZone: string
  workout?: Workout
  initialDate?: string
  focusHeadingOnMount?: boolean
  onBack?: () => void
  onDelete?: () => void
  onEditingChange?: (editing: boolean) => void
  savedFeedback?: string
  summary?: ReactNode
  onSaved: (workout: Workout) => void
  onCancel?: () => void
}

export function WorkoutEditor({ api, exerciseApi, timeZone, workout, initialDate, focusHeadingOnMount, onSaved, onCancel, onBack, onDelete, onEditingChange, savedFeedback, summary }: Props) {
  const [initialInstant, setInitialInstant] = useState(() => workout?.startedAt ?? new Date().toISOString())
  const [local, setLocal] = useState(() => {
    const fields = localFields(initialInstant, timeZone)
    return !workout && initialDate ? { ...fields, date: initialDate } : fields
  })
  const [timeEdited, setTimeEdited] = useState(false)
  const [offset, setOffset] = useState('')
  const [items, setItems] = useState(() => initExercises(workout))
  const [startOpen, setStartOpen] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const retryFocus = useRef(false)
  const retryButton = useRef<HTMLButtonElement>(null)
  const revision = useRef(0)
  const requestedRevision = useRef(-1)
  const queuedWrite = useRef<Write | undefined>(undefined)
  const savedIds = useRef(new Map<string, string>())
  const allowLeave = useRef(false)
  const [errors, setErrors] = useState<Errors>({})
  const [message, setMessage] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [picker, setPicker] = useState<string>()
  const [selection, setSelection] = useState<{ exercise: string; set?: string }>()
  const editing = dirty || pending || picker !== undefined || selection !== undefined
  useLayoutEffect(() => {
    onEditingChange?.(editing)
  }, [editing, onEditingChange])
  const targetExercise = items.find(item => item.key === selection?.exercise)
  const targetIndex = targetExercise?.sets.findIndex(set => set.key === selection?.set) ?? -1
  const targetSet = targetExercise?.sets[targetIndex]
  const targetPath = `/exercises/${items.findIndex(item => item.key === selection?.exercise)}/sets/${targetIndex}`
  const formRef = useRef<HTMLFormElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (focusHeadingOnMount && document.activeElement === document.body) headingRef.current?.focus()
  }, [focusHeadingOnMount])
  const [needsErrorFocus, setNeedsErrorFocus] = useState(false)
  const [itemFocus, setItemFocus] = useState<string>()
  const stayRef = useRef<HTMLButtonElement>(null)
  const previousZone = useRef(timeZone)
  const pickerOpener = useRef<HTMLElement | null>(null)
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  useEffect(() => {
    if (previousZone.current !== timeZone) {
      previousZone.current = timeZone
      setOffset('')
      if (!timeEdited) {
        const fields = localFields(initialInstant, timeZone)
        setLocal(!workout && initialDate ? { ...fields, date: initialDate } : fields)
      }
    }
  }, [timeZone, timeEdited, initialInstant, initialDate, workout])

  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    !allowLeave.current && (dirty || busy.current) && currentLocation.pathname !== nextLocation.pathname)
  const blockerRef = useRef(blocker)
  useEffect(() => { blockerRef.current = blocker }, [blocker])
  useEffect(() => {
    if (!dirty && !pending) return
    function unload(event: BeforeUnloadEvent) {
      if (!allowLeave.current) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', unload)
    return () => window.removeEventListener('beforeunload', unload)
  }, [dirty, pending])

  const unchanged = !timeEdited && Boolean(workout)
  const choices = unchanged ? [] : resolveLocalTime(local.date, local.time, timeZone)
  const initialLocal = localFields(initialInstant, timeZone)
  const sameMinute = Boolean(workout && local.date === initialLocal.date && local.time === initialLocal.time)
  const dateInstant = Date.parse(`${local.date}T00:00:00Z`)
  const dateLabel = Number.isFinite(dateInstant) ? dateFormatter.format(dateInstant) : local.date || 'Выберите дату'
  const originalOffset = offsetAtInstant(initialInstant, timeZone)
  const effectiveOffset = offset || (sameMinute ? originalOffset : '')
  const originalTime = unchanged || (sameMinute && effectiveOffset === originalOffset)

  const startedAt = originalTime ? initialInstant : choices.length === 1 ? choices[0].instant : choices.find(choice => choice.offset === effectiveOffset)?.instant

  function changeItems(update: (current: DraftExercise[]) => DraftExercise[], clearedErrors?: string[]) {
    revision.current++
    const next = update(items)
    setDirty(true)
    setErrors(previous => clearedErrors ? Object.fromEntries(Object.entries(previous).filter(([path]) => !clearedErrors.includes(path))) : {})
    setMessage('')
    setItems(next)
    if (workout && !unknown) void save(next)
  }

  useEffect(() => {
    if (!itemFocus) return
    formRef.current?.querySelector<HTMLElement>(itemFocus)?.focus()
    setItemFocus(undefined)
  }, [itemFocus])

  function closeSetDialog() {
    setSelection(undefined)
    setItemFocus(targetSet ? `[data-set-key="${targetSet.key}"]` : `[data-add-set="${selection?.exercise}"]`)
  }

  function applySet(item: DraftExercise, set: SetInput) {
    const setsPath = `/exercises/${items.indexOf(item)}/sets`
    const changed = targetSet ? changedSetFields(targetSet, set) : []
    if (targetSet && !changed.length) { closeSetDialog(); return }
    const clearedErrors = targetSet ? [targetPath, ...changed.map(field => `${targetPath}/${field}`)] : [setsPath]
    changeItems(current => current.map(entry => {
      if (entry.key !== item.key) return entry
      const sets = targetSet
        ? entry.sets.map(row => row.key === targetSet.key ? set : row)
        : [...entry.sets, set]
      return { ...entry, sets }
    }), clearedErrors)
    closeSetDialog()
  }

  function showFieldErrors(next: Errors) {
    setErrors(next)
    if (next['/startedAt']) setStartOpen(true)
    setNeedsErrorFocus(true)
  }

  function removeSet(item: DraftExercise, setIndex: number) {
    setSelection(undefined)
    const next = item.sets[setIndex + 1] ?? item.sets[setIndex - 1]
    changeItems(current => current.map(entry => entry.key === item.key
      ? { ...entry, sets: entry.sets.filter((_, index) => index !== setIndex) } : entry))
    setItemFocus(next ? `[data-set-key="${next.key}"]` : `[data-add-set="${item.key}"]`)
  }

  function removeExercise(item: DraftExercise, index: number) {
    const next = items[index + 1] ?? items[index - 1]
    changeItems(current => current.filter(entry => entry.key !== item.key))
    setItemFocus(next ? `[data-exercise-key="${next.key}"] [data-add-set]` : '[data-add-exercise]')
  }

  function openPicker(key: string) {
    pickerOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setPicker(key)
  }
  function closePicker() {
    setPicker(undefined)
    requestAnimationFrame(() => pickerOpener.current?.focus())
  }
  function selected(exercise: Exercise) {
    if (picker !== 'new' && items.find(item => item.key === picker)?.exerciseId === exercise.id) {
      closePicker()
      return
    }
    if (picker === 'new') {
      const item = newExercise(exercise)
      changeItems(current => [...current, item])
    } else {
      changeItems(current => current.map(item => item.key === picker ? replaceExercise(item, exercise) : item))
    }
    closePicker()
  }
  function changeTime(field: 'date' | 'time', value: string) {
    revision.current++
    setLocal(previous => ({ ...previous, [field]: value }))
    setTimeEdited(true)
    setDirty(true)
    setOffset('')
    setErrors(previous => ({ ...previous, '/startedAt': '' }))
  }
  useEffect(() => {
    if (!needsErrorFocus || pending || blocker.state === 'blocked') return
    const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? formRef.current?.querySelector<HTMLElement>('[role="alert"][tabindex]')
    target?.focus()
    setNeedsErrorFocus(false)
  }, [needsErrorFocus, pending, blocker.state])

  async function save(draft: DraftExercise[]) {
    if (busy.current && (!workout || requestedRevision.current === revision.current)) return
    const next: Errors = {}
    if (!startedAt) next['/startedAt'] = choices.length > 1 ? 'Выберите смещение для этого времени.' : 'Проверьте дату и время. Это время может не существовать в выбранном часовом поясе.'
    const exercises = validateExercises(draft, next)
    setMessage('')
    if (Object.keys(next).length || !startedAt) { showFieldErrors(next); return }
    requestedRevision.current = revision.current
    queuedWrite.current = { revision: revision.current, input: { startedAt, exercises }, draft }
    if (busy.current) return
    busy.current = true
    setPending(true)
    setUnknown(false)
    let sendingRevision = revision.current
    try {
      while (queuedWrite.current && active.current) {
        const write: Write = queuedWrite.current
        queuedWrite.current = undefined
        sendingRevision = write.revision
        const saved = workout
          ? await api.replaceWorkout(workout.id, {
              ...write.input,
              exercises: write.input.exercises.map((item, index) => {
                const id = savedIds.current.get(write.draft[index].key)
                return id ? { ...item, id } : item
              }),
            })
          : await api.createWorkout({ startedAt, exercises: exercises.map(({ exerciseId, sets }) => ({ exerciseId, sets })) })
        if (!active.current) return
        if (workout) {
          // PATCH replaces the ordered list and assigns IDs to new workout exercises.
          // Keep the draft keys so an open dialog and its focus target survive the response.
          savedIds.current = new Map(saved.exercises.map((item, index) => [write.draft[index].key, item.id]))
          setInitialInstant(saved.startedAt)
          if (write.revision === revision.current) {
            setItems(initExercises(saved, write.draft))
            setTimeEdited(false)
            setOffset('')
            setLocal(localFields(saved.startedAt, timeZone))
            setDirty(false)
            setErrors({})
            if (retryFocus.current && (document.activeElement === document.body || document.activeElement === retryButton.current)) {
              headingRef.current?.focus()
            }
          } else {
            const ids = savedIds.current
            setItems(current => current.map(item => ({ ...item, id: ids.get(item.key) ?? item.id })))
          }
        } else {
          allowLeave.current = true
        }
        onSaved(saved)
        if (blockerRef.current.state === 'blocked' && write.revision === revision.current) {
          if (workout) blockerRef.current.proceed()
          else blockerRef.current.reset()
        }
      }
    } catch (error) {
      queuedWrite.current = undefined
      if (!active.current) return
      const currentError = sendingRevision === revision.current
      if (error instanceof ApiError) {
        if (error.status === 422) {
          const mapped: Errors = {}
          if (currentError) {
            for (const field of error.fieldErrors) if (field.location === 'body') mapped[field.field] = field.message
            showFieldErrors(mapped)
          }
          setMessage(error.message)
        } else if (error.status === 404) {
          setMessage(workout ? 'Тренировка или выбранное упражнение недоступны. Проверьте выбранные упражнения.' : 'Выбранное упражнение недоступно. Проверьте упражнения.')
          setNeedsErrorFocus(currentError)
        } else if (error.status === 0 || error.status >= 500 || (error.status >= 200 && error.status < 300)) {
          setUnknown(true)
          setNeedsErrorFocus(currentError)
        } else {
          setMessage(error.message)
          setNeedsErrorFocus(currentError)
        }
      } else {
        setUnknown(true)
        setNeedsErrorFocus(currentError)
      }
    } finally {
      busy.current = false
      retryFocus.current = false
      if (active.current) setPending(false)
    }
  }

  function saveChangedTime() {
    if (workout && timeEdited && !unknown && requestedRevision.current !== revision.current) void save(items)
  }

  function finishTimeInput(event: KeyboardEvent<HTMLInputElement>) {
    if (!workout || event.key !== 'Enter') return
    event.preventDefault()
    saveChangedTime()
  }

  return (
    <section className="workout-editor" data-saved={Boolean(workout)}>
      <h1 ref={headingRef} tabIndex={-1}>{workout ? 'Тренировка' : 'Новая тренировка'}</h1>
      {(onBack || onDelete) && <div className="workout-editor__toolbar">
        {onBack && <Button tone="text" onClick={onBack}><Icon name="chevron-left" size="small" /> Назад</Button>}
        {workout && onDelete && <WorkoutActions disabled={pending} onDelete={onDelete} />}
      </div>}
      {summary}
      <form ref={formRef} noValidate onSubmit={event => {
        event.preventDefault()
        if (workout) saveChangedTime()
        else void save(items)
      }} className="workout-editor__form">
        {message && <Notice tone="error" role="alert" tabIndex={-1}>{message}</Notice>}
        {unknown && <Notice tone="error" role="alert" tabIndex={-1}>Не удалось подтвердить сохранение. Проверьте запись перед повторной отправкой. <a href={workout ? `/workouts/${workout.id}` : '/workouts'} target="_blank" rel="noopener noreferrer">Проверить {workout ? 'тренировку' : 'историю'} (в новой вкладке)</a></Notice>}
        {workout && (unknown || message) && <Button ref={retryButton} tone="secondary" disabled={pending}
          onClick={() => { retryFocus.current = true; void save(items) }}>Повторить сохранение</Button>}
        <fieldset className="workout-editor__fields" disabled={pending && !workout}>
          <section className="workout-editor__panel">
            <h2><button className="workout-editor__toggle" type="button" aria-expanded={startOpen} aria-controls="workout-start-fields" onClick={() => setStartOpen(!startOpen)}>
              <span><span className="workout-editor__sr-context">Начало тренировки: </span>{dateLabel} · {local.time || 'Выберите время'}</span>
              <Icon name={startOpen ? 'chevron-down' : 'chevron-right'} size="small" />
            </button></h2>
            {!startOpen && errors['/startedAt'] && <p className="workout-editor__error-summary">{errors['/startedAt']}</p>}
            <fieldset className="workout-editor__body" aria-label="Начало тренировки" id="workout-start-fields" hidden={!startOpen}
              onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) saveChangedTime()
              }}>
              <p className="workout-editor__meta">Часовой пояс: {timeZone}</p>
              <div className="workout-editor__datetime">
                <TextField onKeyDown={finishTimeInput} label="Дата" type="date" lang="ru" min="0001-01-01" max="9999-12-31" error={!local.date ? errors['/startedAt'] : undefined} value={local.date} onChange={event => changeTime('date', event.target.value)} required />
                <TextField onKeyDown={finishTimeInput} label="Время" type="time" lang="ru" value={local.time} onChange={event => changeTime('time', event.target.value)} required error={local.date && !(!unchanged && choices.length > 1) ? errors['/startedAt'] : undefined} />
              </div>
              {!unchanged && choices.length > 1 && <Select label="Смещение UTC" placeholder="Выберите смещение" value={effectiveOffset} onChange={event => { revision.current++; setOffset(event.target.value); setDirty(true); setErrors(previous => ({ ...previous, '/startedAt': '' })) }} required error={errors['/startedAt']} hint="Это локальное время встречается дважды.">
                {choices.map(choice => <option key={choice.offset} value={choice.offset}>UTC{choice.offset}</option>)}
              </Select>}
            </fieldset>
          </section>
          <h2>Упражнения</h2>
          {items.length === 0 && <ContentState state="empty" title="Пока нет упражнений" message="Упражнения можно добавить сейчас или позже." />}
          {errors['/exercises'] && <Notice tone="error" role="alert" tabIndex={-1}>{errors['/exercises']}</Notice>}
          {items.map((item, index) => (
            <ExerciseCard key={item.key} item={item} path={`/exercises/${index}`} errors={errors}
              onSelectSet={set => setSelection({ exercise: item.key, set })}
              onReplace={() => openPicker(item.key)} onRemove={() => removeExercise(item, index)}
              history={{ api: exerciseApi, before: startedAt, excludeWorkoutId: workout?.id, timeZone,
                onCopy: sets => changeItems(current => current.map(entry => entry.key === item.key ? { ...entry, sets } : entry)),
              }} />
          ))}
          <Button tone="secondary" data-add-exercise aria-label="Добавить упражнение" aria-haspopup="dialog" onClick={() => openPicker('new')}>
            <span className="workout-editor__add-label">Добавить упражнение</span>
            {workout && <span className="workout-editor__add-icon"><Icon name="plus" /></span>}
          </Button>
        </fieldset>
        {workout && pending && <p className="workout-editor__meta" role="status">Сохраняем изменения…</p>}
        {savedFeedback && !dirty && <Notice tone="success">{savedFeedback}</Notice>}
        {!workout && <div className="workout-editor__actions">
          <Button type="submit" loadingLabel={pending ? 'Сохраняем…' : undefined}>Сохранить</Button>
          <Button tone="secondary" disabled={pending} onClick={onCancel}>Отмена</Button>
        </div>}
      </form>
      {targetExercise && <SetDialog exercise={targetExercise} existing={targetSet}
        number={targetSet ? targetIndex + 1 : targetExercise.sets.length + 1}
        errors={errors} path={targetPath} onApply={set => applySet(targetExercise, set)}
        onRemove={targetSet ? () => removeSet(targetExercise, targetIndex) : undefined} onClose={closeSetDialog} />}
      {picker !== undefined && <SelectExercise api={exerciseApi} onSelect={selected} onClose={closePicker} renderCreate={(context, close) => <CreateExerciseDialog api={exerciseApi} {...context} onCreated={selected} onClose={close} />} />}
      {blocker.state === 'blocked' && <Dialog open title={pending ? 'Сохранение ещё не завершено' : 'Выйти без сохранения?'} onClose={() => blocker.reset()} initialFocusRef={stayRef}>
        <p>{pending ? 'Дождитесь завершения сохранения.' : 'Изменения тренировки будут потеряны.'}</p>
        <div className="workout-editor__actions">
          <Button ref={stayRef} tone="secondary" onClick={() => blocker.reset()}>Продолжить редактирование</Button>
          <Button tone="danger" disabled={pending} onClick={() => { allowLeave.current = true; blocker.proceed() }}>Выйти без сохранения</Button>
        </div>
      </Dialog>}
    </section>
  )
}
