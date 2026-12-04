import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useBlocker } from 'react-router'
import { exerciseTypeLabels, type ExerciseApi } from '../../entities/exercise'
import type { WorkoutApi } from '../../entities/workout'
import { CreateExerciseDialog } from '../../features/create-exercise'
import { SelectExercise } from '../../features/select-exercise'
import { ApiError, type Exercise, type Workout } from '../../shared/api'
import { formatSetCount, localFields, offsetAtInstant, resolveLocalTime } from '../../shared/lib/workout-values'
import { Button, ContentState, Dialog, Icon, IconButton, Notice, NumberField, Select, TextField } from '../../shared/ui'
import { ExerciseHistoryPanel } from './exercise-history'
import { AddSetDialog } from './add-set-dialog'
import { type SetInput, initExercises, newExercise, replaceExercise, validateExercises, type DraftExercise, type Errors } from './model'
import './styles.css'

const dateFormatter = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: 'UTC' })

type Props = {
  api: WorkoutApi
  exerciseApi: ExerciseApi
  timeZone: string
  workout?: Workout
  focusHeadingOnMount?: boolean
  onSaved: (workout: Workout) => void
  onCancel: () => void
}

export function WorkoutEditor({ api, exerciseApi, timeZone, workout, focusHeadingOnMount, onSaved, onCancel }: Props) {
  const [initialInstant] = useState(() => workout?.startedAt ?? new Date().toISOString())
  const [local, setLocal] = useState(() => localFields(initialInstant, timeZone))
  const [timeEdited, setTimeEdited] = useState(false)
  const [offset, setOffset] = useState('')
  const [items, setItems] = useState(() => initExercises(workout))
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [startOpen, setStartOpen] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const allowLeave = useRef(false)
  const [errors, setErrors] = useState<Errors>({})
  const [message, setMessage] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [picker, setPicker] = useState<string>()
  const [addingTo, setAddingTo] = useState<string>()
  const targetExercise = items.find(item => item.key === addingTo)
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
      if (!timeEdited) setLocal(localFields(initialInstant, timeZone))
    }
  }, [timeZone, timeEdited, initialInstant])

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

  function changeItems(update: (current: DraftExercise[]) => DraftExercise[], clearPath?: string) {
    setDirty(true)
    setErrors(previous => clearPath ? Object.fromEntries(Object.entries(previous).filter(([path]) => path !== clearPath)) : {})
    setMessage('')
    setItems(update)
  }

  useEffect(() => {
    if (!itemFocus) return
    formRef.current?.querySelector<HTMLElement>(itemFocus)?.focus()
    setItemFocus(undefined)
  }, [itemFocus])

  function closeSetDialog() {
    setAddingTo(undefined)
    setItemFocus(`[data-add-set="${addingTo}"]`)
  }

  function addSet(item: DraftExercise, set: SetInput) {
    const setsPath = `/exercises/${items.indexOf(item)}/sets`
    changeItems(current => current.map(entry => entry.key === item.key
      ? { ...entry, sets: [...entry.sets, set] }
      : entry), setsPath)
    setExpanded(previous => ({ ...previous, [item.key]: true }))
    closeSetDialog()
  }

  function showFieldErrors(next: Errors) {
    setErrors(next)
    if (next['/startedAt']) setStartOpen(true)
    const open: Record<string, boolean> = {}
    for (const path of Object.keys(next)) {
      const match = /^\/exercises\/(\d+)(?:\/|$)/.exec(path)
      const item = match && items[Number(match[1])]
      if (item) open[item.key] = true
    }
    setExpanded(previous => ({ ...previous, ...open }))
    setNeedsErrorFocus(true)
  }

  function removeSet(item: DraftExercise, setIndex: number) {
    const next = item.sets[setIndex + 1] ?? item.sets[setIndex - 1]
    changeItems(current => current.map(entry => entry.key === item.key
      ? { ...entry, sets: entry.sets.filter((_, index) => index !== setIndex) } : entry))
    setItemFocus(next ? `[data-set-key="${next.key}"] input` : `[data-add-set="${item.key}"]`)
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
    if (picker === 'new') {
      const item = newExercise(exercise)
      changeItems(current => [...current, item])
      setExpanded(previous => ({ ...previous, [item.key]: true }))
    } else {
      changeItems(current => current.map(item => item.key === picker ? replaceExercise(item, exercise) : item))
    }
    closePicker()
  }
  function changeTime(field: 'date' | 'time', value: string) {
    setLocal(previous => ({ ...previous, [field]: value }))
    setTimeEdited(true)
    setDirty(true)
    setOffset('')
    setErrors(previous => ({ ...previous, '/startedAt': '' }))
  }
  useEffect(() => {
    if (!needsErrorFocus || pending || blocker.state === 'blocked') return
    const target = formRef.current?.querySelector<HTMLElement>('.workout-editor__body:not([hidden]) [aria-invalid="true"]') ?? formRef.current?.querySelector<HTMLElement>('[role="alert"][tabindex]')
    target?.focus()
    setNeedsErrorFocus(false)
  }, [needsErrorFocus, pending, blocker.state])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || picker !== undefined) return
    const next: Errors = {}
    if (!startedAt) next['/startedAt'] = choices.length > 1 ? 'Выберите смещение для этого времени.' : 'Проверьте дату и время. Это время может не существовать в выбранном часовом поясе.'
    const exercises = validateExercises(items, next)
    setMessage('')
    if (Object.keys(next).length || !startedAt) { showFieldErrors(next); return }
    setErrors({})
    busy.current = true
    setPending(true)
    setUnknown(false)
    try {
      const saved = workout
        ? await api.replaceWorkout(workout.id, { startedAt, exercises })
        : await api.createWorkout({ startedAt, exercises: exercises.map(({ exerciseId, sets }) => ({ exerciseId, sets })) })
      if (!active.current) return
      allowLeave.current = true
      if (blockerRef.current.state === 'blocked') blockerRef.current.reset()
      onSaved(saved)
    } catch (error) {
      if (!active.current || error instanceof DOMException && error.name === 'AbortError') return
      if (error instanceof ApiError) {
        if (error.status === 422) {
          const mapped: Errors = {}
          for (const field of error.fieldErrors) if (field.location === 'body') mapped[field.field] = field.message
          showFieldErrors(mapped)
          setMessage(error.message)
        } else if (error.status === 404) {
          setMessage(workout ? 'Тренировка или выбранное упражнение недоступны. Проверьте выбранные упражнения.' : 'Выбранное упражнение недоступно. Проверьте упражнения.')
          setNeedsErrorFocus(true)
        } else if (error.status === 0 || error.status >= 500 || (error.status >= 200 && error.status < 300)) {
          setUnknown(true)
          setNeedsErrorFocus(true)
        } else {
          setMessage(error.message)
          setNeedsErrorFocus(true)
        }
      } else {
        setUnknown(true)
        setNeedsErrorFocus(true)
      }
    } finally {
      busy.current = false
      if (active.current) setPending(false)
    }
  }

  return (
    <section className="workout-editor">
      <h1 ref={headingRef} tabIndex={-1}>{workout ? 'Редактировать тренировку' : 'Новая тренировка'}</h1>
      <form ref={formRef} noValidate onSubmit={event => void submit(event)} className="workout-editor__form">
        {message && <Notice tone="error" role="alert" tabIndex={-1}>{message}</Notice>}
        {unknown && <Notice tone="error" role="alert" tabIndex={-1}>Не удалось подтвердить сохранение. Проверьте запись перед повторной отправкой. <a href={workout ? `/workouts/${workout.id}` : '/workouts'} target="_blank" rel="noopener noreferrer">Проверить {workout ? 'тренировку' : 'историю'} (в новой вкладке)</a></Notice>}
        <fieldset className="workout-editor__fields" disabled={pending}>
          <section className="workout-editor__panel">
            <h2><button className="workout-editor__toggle" type="button" aria-expanded={startOpen} aria-controls="workout-start-fields" onClick={() => setStartOpen(!startOpen)}>
              <span><span className="workout-editor__sr-context">Начало тренировки: </span>{dateLabel} · {local.time || 'Выберите время'}</span>
              <Icon name={startOpen ? 'chevron-down' : 'chevron-right'} size="small" />
            </button></h2>
            {!startOpen && errors['/startedAt'] && <p className="workout-editor__error-summary">{errors['/startedAt']}</p>}
            <div className="workout-editor__body" id="workout-start-fields" hidden={!startOpen}>
              <p className="workout-editor__meta">Часовой пояс: {timeZone}</p>
              <div className="workout-editor__datetime">
                <TextField label="Дата" type="date" lang="ru" min="0001-01-01" max="9999-12-31" error={!local.date ? errors['/startedAt'] : undefined} value={local.date} onChange={event => changeTime('date', event.target.value)} required />
                <TextField label="Время" type="time" lang="ru" value={local.time} onChange={event => changeTime('time', event.target.value)} required error={local.date && !(!unchanged && choices.length > 1) ? errors['/startedAt'] : undefined} />
              </div>
              {!unchanged && choices.length > 1 && <Select label="Смещение UTC" placeholder="Выберите смещение" value={effectiveOffset} onChange={event => { setOffset(event.target.value); setDirty(true); setErrors(previous => ({ ...previous, '/startedAt': '' })) }} required error={errors['/startedAt']} hint="Это локальное время встречается дважды.">
                {choices.map(choice => <option key={choice.offset} value={choice.offset}>UTC{choice.offset}</option>)}
              </Select>}
            </div>
          </section>
          <h2>Упражнения</h2>
          {items.length === 0 && <ContentState state="empty" title="Добавьте первое упражнение" message="Подходы можно добавить сейчас или позже." />}
          {(errors.exercises || errors['/exercises']) && <Notice tone="error" role="alert" tabIndex={-1}>{errors.exercises || errors['/exercises']}</Notice>}
          {items.map((item, ei) => {
            const path = `/exercises/${ei}`
            const firstError = Object.entries(errors).find(([field, message]) => message && (field === path || field.startsWith(`${path}/`)))?.[1]
            return (
              <section key={item.key} className="workout-editor__panel" data-exercise-key={item.key}>
                <div className="workout-editor__row">
                  <h3><button type="button" className="workout-editor__toggle" aria-expanded={Boolean(expanded[item.key])} aria-controls={`exercise-fields-${item.key}`}
                    onClick={() => setExpanded(previous => ({ ...previous, [item.key]: !previous[item.key] }))}>
                    <Icon name={expanded[item.key] ? 'chevron-down' : 'chevron-right'} size="small" />
                    <span><span id={`exercise-name-${item.key}`}>{item.name}</span>
                      <span className="workout-editor__count">{formatSetCount(item.sets.length)}</span></span>
                  </button></h3>
                  <IconButton label="Добавить подход" data-add-set={item.key} aria-describedby={`exercise-name-${item.key}`} icon={<span aria-hidden="true">+</span>} aria-haspopup="dialog" onClick={() => setAddingTo(item.key)} />
                </div>
                {!expanded[item.key] && firstError && <p className="workout-editor__error-summary">{firstError}</p>}
                <div className="workout-editor__body" id={`exercise-fields-${item.key}`} hidden={!expanded[item.key]}>
                  <p className="workout-editor__meta workout-editor__exercise-meta">{exerciseTypeLabels[item.type]}</p>
                  {errors[path] || errors[`${path}/exerciseId`] || errors[`${path}/id`] || errors[`${path}/sets`] ? <Notice tone="error" role="alert" tabIndex={-1}>{errors[path] || errors[`${path}/exerciseId`] || errors[`${path}/id`] || errors[`${path}/sets`]}</Notice> : null}
                  {expanded[item.key] && <ExerciseHistoryPanel key={item.exerciseId} api={exerciseApi} item={item} before={startedAt}
                    excludeWorkoutId={workout?.id} timeZone={timeZone}
                    onCopy={sets => changeItems(current => current.map(entry => entry.key === item.key ? { ...entry, sets } : entry))} />}
                  {item.sets.map((set, si) => {
                    const base = `${path}/sets/${si}`
                    const change = (field: keyof typeof set, value: string, errorField: string) => changeItems(current => current.map(entry => entry.key === item.key ? { ...entry, sets: entry.sets.map(row => row.key === set.key ? { ...row, [field]: value } : row) } : entry), `${base}/${errorField}`)
                    return (
                      <fieldset className="workout-editor__set" key={set.key} data-type={item.type} data-set-key={set.key}>
                        <legend>Подход {si + 1}<span className="workout-editor__sr-context">: {item.name}</span></legend>
                        {item.type === 'strength' ? <>
                          <NumberField label="Повторения" value={set.repetitions} error={errors[`${base}/repetitions`]} onChange={event => change('repetitions', event.target.value, 'repetitions')} />
                          <NumberField label="Вес" kind="decimal" unit="кг" value={set.weight} error={errors[`${base}/weightGrams`]} onChange={event => change('weight', event.target.value, 'weightGrams')} />
                        </> : <>
                          <NumberField label="Минуты" value={set.minutes} error={errors[`${base}/durationSeconds`]} onChange={event => change('minutes', event.target.value, 'durationSeconds')} />
                          <NumberField label="Секунды" value={set.seconds} error={errors[`${base}/durationSeconds`]} onChange={event => change('seconds', event.target.value, 'durationSeconds')} />
                          <div className="workout-editor__distance"><NumberField label="Дистанция" kind="decimal" unit="км" value={set.distance} error={errors[`${base}/distanceMeters`]} onChange={event => change('distance', event.target.value, 'distanceMeters')} /></div>
                        </>}
                        <IconButton label={`Удалить подход ${si + 1}`} aria-describedby={`exercise-name-${item.key}`} icon={<Icon name="trash-2" />} onClick={() => removeSet(item, si)} />
                        {errors[base] || errors[`${base}/type`] ? <Notice tone="error" role="alert" tabIndex={-1}>{errors[base] || errors[`${base}/type`]}</Notice> : null}
                      </fieldset>
                    )
                  })}
                  <div className="workout-editor__exercise-actions">
                    <IconButton label="Заменить упражнение" aria-describedby={`exercise-name-${item.key}`} icon={<Icon name="arrow-right" />} onClick={() => openPicker(item.key)} />
                    <IconButton label="Удалить упражнение" aria-describedby={`exercise-name-${item.key}`} icon={<Icon name="trash-2" />} onClick={() => removeExercise(item, ei)} />
                  </div>
                </div>
              </section>
            )
          })}
          <Button tone="secondary" data-add-exercise onClick={() => openPicker('new')}>Добавить упражнение</Button>
        </fieldset>
        <div className="workout-editor__actions">
          <Button type="submit" loadingLabel={pending ? 'Сохраняем…' : undefined}>Сохранить</Button>
          <Button tone="secondary" disabled={pending} onClick={onCancel}>Отмена</Button>
        </div>
      </form>
      {targetExercise && <AddSetDialog exercise={targetExercise}
        onAdd={set => addSet(targetExercise, set)} onClose={closeSetDialog} />}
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
