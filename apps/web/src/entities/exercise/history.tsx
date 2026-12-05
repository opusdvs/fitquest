import { useInfiniteQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import type { ExerciseHistoryEntry, WorkoutSet } from '../../shared/api'
import { Button, Notice, TextField } from '../../shared/ui'
import { exerciseHistoryQueryKey, type ExerciseApi } from './model'
import { historyPeriod } from './history-period'
import './history.css'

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

export function HistoryEntry({ entry, timeZone }: {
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

export function ExerciseHistoryList({ api, exerciseId, timeZone, excludeWorkoutId }: {
  api: ExerciseApi
  exerciseId: string
  timeZone: string
  excludeWorkoutId?: string
}) {
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const period = historyPeriod(first, last, timeZone)
  const errorId = useId()
  const history = useInfiniteQuery({
    queryKey: [...exerciseHistoryQueryKey, 'list', exerciseId, excludeWorkoutId, period],
    queryFn: ({ pageParam, signal }) => api.listExerciseHistory(exerciseId, {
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
  return <div className="exercise-history">
    <div className="exercise-history__period">
      <TextField label="С даты" type="date" min="0001-01-01" max="9999-12-31" value={first} aria-invalid={!period || undefined} aria-describedby={!period ? errorId : undefined} onChange={event => setFirst(event.target.value)} />
      <TextField label="По дату" type="date" min="0001-01-01" max="9999-12-31" value={last} aria-invalid={!period || undefined} aria-describedby={!period ? errorId : undefined} onChange={event => setLast(event.target.value)} />
    </div>
    {!period ? <Notice id={errorId} tone="error" role="alert">Проверьте даты начала и окончания периода.</Notice> : <>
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
  </div>
}
