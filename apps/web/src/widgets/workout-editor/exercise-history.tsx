import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { exerciseHistoryQueryKey, type ExerciseApi } from '../../entities/exercise'
import type { ExerciseHistoryEntry, WorkoutSet } from '../../shared/api'
import { Button, Dialog, Icon, Notice, TextField } from '../../shared/ui'
import { prepareHistoryCopy } from './copy-history'
import { historyPeriod } from './history-period'
import type { DraftExercise, SetInput } from './model'

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 })

function describeSet(set: WorkoutSet) {
  const values = []
  if (set.type === 'strength') {
    if (set.weightGrams !== undefined) values.push(`${number.format(set.weightGrams / 1000)} кг`)
    if (set.repetitions !== undefined) values.push(`${set.repetitions} повт.`)
  } else {
    if (set.durationSeconds !== undefined) {
      const minutes = Math.floor(set.durationSeconds / 60)
      const seconds = set.durationSeconds % 60
      if (minutes) values.push(`${minutes} мин`)
      if (seconds) values.push(`${seconds} с`)
    }
    if (set.distanceMeters !== undefined) values.push(`${number.format(set.distanceMeters / 1000)} км`)
  }
  return values.join(' · ')
}

function compactResult(set: WorkoutSet) {
  if (set.type === 'strength' && set.weightGrams !== undefined && set.repetitions !== undefined) {
    return `${number.format(set.weightGrams / 1000)} кг × ${set.repetitions}`
  }
  if (set.type === 'cardio' && set.durationSeconds !== undefined) {
    const duration = `${Math.floor(set.durationSeconds / 60)}:${String(set.durationSeconds % 60).padStart(2, '0')}`
    return set.distanceMeters === undefined ? duration : `${duration} · ${number.format(set.distanceMeters / 1000)} км`
  }
  return describeSet(set)
}

function HistoryEntry({ entry, timeZone }: {
  entry: ExerciseHistoryEntry
  timeZone: string
}) {
  const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short', timeZone })
  return <div className="exercise-history__entry">
    <time dateTime={entry.startedAt}>{date.format(new Date(entry.startedAt))}</time>
    {entry.exercises.map((exercise, index) => <div key={exercise.id}>
      {entry.exercises.length > 1 && <span>{exercise.name} · блок {index + 1}</span>}
      <ol className="exercise-history__sets">
        {exercise.sets.map((set, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: Ordered read-only set records have no ID.
          <li key={i}>{describeSet(set)}</li>
        ))}
      </ol>
    </div>)}
  </div>
}

type Props = {
  api: ExerciseApi
  item: DraftExercise
  before?: string
  excludeWorkoutId?: string
  timeZone: string
  onCopy: (sets: SetInput[]) => void
}

function HistoryDialog({ api, item, timeZone, excludeWorkoutId, onClose }: Omit<Props, 'before' | 'onCopy'> & { onClose: () => void }) {
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const period = historyPeriod(first, last, timeZone)
  const history = useInfiniteQuery({
    queryKey: [...exerciseHistoryQueryKey, 'list', item.exerciseId, excludeWorkoutId, period],
    queryFn: ({ pageParam, signal }) => api.listExerciseHistory(item.exerciseId, {
      ...period, excludeWorkoutId, cursor: pageParam,
    }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.nextCursor,
    enabled: Boolean(period),
    retry: false,
    networkMode: 'always',
  })
  // A workout can move to a later page if its start time changes between requests.
  const entries = new Map<string, ExerciseHistoryEntry>()
  for (const page of history.data?.pages ?? []) {
    for (const entry of page.items) entries.set(entry.workoutId, entry)
  }
  const closeRef = useRef<HTMLButtonElement>(null)
  return <Dialog open layout="wide" title={`История упражнения: ${item.name}`} onClose={onClose} initialFocusRef={closeRef}
    actions={<Button ref={closeRef} tone="secondary" onClick={onClose}>Закрыть</Button>}>
    <div className="workout-editor__datetime">
      <TextField label="С даты" type="date" min="0001-01-01" max="9999-12-31" value={first} onChange={event => setFirst(event.target.value)} />
      <TextField label="По дату" type="date" min="0001-01-01" max="9999-12-31" value={last} onChange={event => setLast(event.target.value)} />
    </div>
    {!period ? <Notice tone="error" role="alert">Проверьте даты начала и окончания периода.</Notice> : <>
      {history.isPending && <p role="status">Загружаем историю…</p>}
      {history.isSuccess && entries.size === 0 && <p>За этот период записанных результатов нет.</p>}
      {Array.from(entries.values(), entry => <HistoryEntry key={entry.workoutId} entry={entry} timeZone={timeZone} />)}
      {history.isError && <Notice tone="error" role="alert">Не удалось загрузить историю.
        <Button tone="text" onClick={() => history.isFetchNextPageError ? void history.fetchNextPage() : void history.refetch()}>Повторить</Button>
      </Notice>}
      {history.hasNextPage && !history.isFetchNextPageError && <Button tone="secondary"
        loadingLabel={history.isFetchingNextPage ? 'Загружаем…' : undefined}
        onClick={() => void history.fetchNextPage()}>Показать ещё</Button>}
    </>}
  </Dialog>
}

export function ExerciseHistoryPanel({ api, item, before, excludeWorkoutId, timeZone, onCopy }: Props) {
  const [open, setOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const id = useId()
  const [replacement, setReplacement] = useState<SetInput[]>()
  const [feedback, setFeedback] = useState('')
  const cancel = useRef<HTMLButtonElement>(null)
  const historyButton = useRef<HTMLButtonElement>(null)
  const previous = useQuery({
    queryKey: [...exerciseHistoryQueryKey, 'previous', item.exerciseId, before, excludeWorkoutId],
    queryFn: ({ signal }) => api.listExerciseHistory(item.exerciseId, { before, excludeWorkoutId, limit: 1 }, signal),
    enabled: Boolean(before),
    retry: false,
    networkMode: 'always',
  })
  const entry = previous.data?.items[0]

  function apply(sets: SetInput[]) {
    onCopy(sets)
    setFeedback('Подходы скопированы в тренировку.')
  }

  function copy(source: WorkoutSet[]) {
    const result = prepareHistoryCopy(item, source)
    if (result.requiresConfirmation) setReplacement(result.sets)
    else if (result.sets === item.sets) setFeedback('Эти значения уже введены.')
    else apply(result.sets)
  }

  return <section className="exercise-history" aria-label="Прошлое выполнение">
    <button className="exercise-history__summary" type="button" aria-label="Действия истории"
      aria-describedby={id} aria-expanded={actionsOpen} aria-controls={`${id}-actions`} onClick={() => setActionsOpen(!actionsOpen)}>
      <span id={id}>{!before ? 'Укажите дату и время тренировки для поиска прошлого выполнения.'
        : previous.isError ? 'Не удалось загрузить прошлое выполнение.'
        : previous.isPending ? 'Загружаем результаты…'
        : entry ? <>
          <time dateTime={entry.startedAt}>{new Intl.DateTimeFormat('ru-RU', {
            day: 'numeric', month: 'short', timeZone,
          }).format(new Date(entry.startedAt))}</time>
          {entry.exercises.map(exercise => <span key={exercise.id}> · <span>{exercise.sets.map(compactResult).join(' / ')}</span></span>)}
        </> : 'До этой тренировки записанных результатов нет.'}</span>
      <Icon name={actionsOpen ? 'chevron-down' : 'chevron-right'} size="small" />
    </button>
    <div id={`${id}-actions`} hidden={!actionsOpen}>
      {entry && <time dateTime={entry.startedAt}>{new Intl.DateTimeFormat('ru-RU', {
        dateStyle: 'medium', timeStyle: 'short', timeZone,
      }).format(new Date(entry.startedAt))}</time>}
      {previous.isError && <Button tone="text" onClick={() => void previous.refetch()}>Повторить</Button>}
      {entry?.exercises.map((exercise, index) => <Button key={exercise.id} tone="text" onClick={() => copy(exercise.sets)}>
        {entry.exercises.length === 1 ? 'Скопировать подходы' : `Скопировать подходы блока ${index + 1}`}
      </Button>)}
      <Button ref={historyButton} tone="text" onClick={() => setOpen(true)}>Вся история</Button>
    </div>
    {feedback && <p role="status">{feedback}</p>}
    {open && createPortal(<HistoryDialog api={api} item={item} timeZone={timeZone} excludeWorkoutId={excludeWorkoutId}
      onClose={() => { setOpen(false); historyButton.current?.focus() }} />, document.body)}
    {replacement && createPortal(<Dialog open title="Заменить введённые значения?" initialFocusRef={cancel}
      onClose={() => setReplacement(undefined)} actions={<>
        <Button ref={cancel} tone="secondary" onClick={() => setReplacement(undefined)}>Отмена</Button>
        <Button onClick={() => { apply(replacement); setReplacement(undefined) }}>Заменить</Button>
      </>}>
      <p>В упражнении «{item.name}» изменятся заполненные поля, значения которых отличаются от предыдущих.</p>
    </Dialog>, document.body)}
  </section>
}
