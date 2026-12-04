import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { exerciseHistoryQueryKey, useExercises, useExerciseCategories, type ExerciseApi } from '../../entities/exercise'
import { calendarQueryKey, historyViewQueryKey, useWorkout, useWorkoutHistory, workoutDetailQueryKey, workoutHistoryQueryKey, type WorkoutApi } from '../../entities/workout'
import { ApiError, type Workout } from '../../shared/api'
import { formatWorkoutTime } from '../../shared/lib/workout-time'
import { Button, ContentState, Dialog, Icon, IconButton, ListRow, Notice } from '../../shared/ui'
import { WorkoutEditor } from '../../widgets/workout-editor'
import { WorkoutResults } from './workout-results'
import './styles.css'

type Props = { api: WorkoutApi; timeZone: string }
type CatalogProps = Props & { exerciseApi: ExerciseApi }

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type HistoryView = { scroll: number; selected: string }
type ReturnState = { from?: string; deleted?: boolean }

function formatStart(startedAt: string, timeZone: string) {
  const instant = new Date(startedAt)
  const localDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone }).format(instant)
  const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', timeZone }).format(instant)
  const yearFormat = new Intl.DateTimeFormat('ru-RU', { year: 'numeric', timeZone })
  const year = yearFormat.format(instant)
  const date = year === yearFormat.format(new Date()) ? localDate : `${localDate} ${year}`
  const time = formatWorkoutTime(startedAt, timeZone)
  return { date, weekday, time }
}

function returnFrom(state: unknown): string {
  const from = (state as ReturnState | undefined)?.from
  // The calendar slice can pass its precise month/day URL; no arbitrary redirects.
  return typeof from === 'string' && /^\/calendar(?:\?[^#]*)?$/.test(from) ? from : '/workouts'
}

function isMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}

function abortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function refreshLists(client: QueryClient) {
  await Promise.all([
    client.cancelQueries({ queryKey: workoutHistoryQueryKey }),
    client.cancelQueries({ queryKey: exerciseHistoryQueryKey }),
    client.cancelQueries({ queryKey: calendarQueryKey }),
  ])
  client.removeQueries({ queryKey: historyViewQueryKey })
  await Promise.all([
    client.resetQueries({ queryKey: workoutHistoryQueryKey }),
    client.resetQueries({ queryKey: exerciseHistoryQueryKey }),
    client.invalidateQueries({ queryKey: calendarQueryKey }),
  ])
}

function cacheSavedWorkout(client: QueryClient, workout: Workout) {
  // Query cancellation aborts pending reads before the confirmed mutation
  // response is written to the detail cache.
  void client.cancelQueries({ queryKey: workoutDetailQueryKey(workout.id) })
  client.setQueryData(workoutDetailQueryKey(workout.id), workout)
  void refreshLists(client)
}

export function WorkoutHistoryPage({ api, timeZone }: Props) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const query = useWorkoutHistory(api)
  const seen = new Set<string>()
  const items = (query.data?.pages.flatMap(page => page.items) ?? []).filter(item => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
  // A single query cache belongs to one session. Keep UI position there, not in
  // persistent browser storage; this also covers the native browser Back action.
  const view = useRef(client.getQueryData<HistoryView>(historyViewQueryKey))
  useEffect(() => {
    if (!view.current || !query.data || query.isFetching) return
    const position = view.current
    const frame = window.requestAnimationFrame(() => {
      const row = document.getElementById(`workout-${position.selected}`)
      row?.focus({ preventScroll: true })
      window.scrollTo(0, position.scroll)
      view.current = undefined
      client.removeQueries({ queryKey: historyViewQueryKey })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [query.data, query.isFetching, client])

  function openWorkout(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return
    event.preventDefault()
    client.setQueryData(historyViewQueryKey, { scroll: window.scrollY, selected: id })
    void navigate(`/workouts/${id}`, { state: { from: '/workouts' } satisfies ReturnState })
  }

  function startWorkout() {
    client.removeQueries({ queryKey: historyViewQueryKey })
    void navigate('/workouts/new')
  }

  const empty = Boolean(query.data && items.length === 0)
  const deleted = (location.state as ReturnState | undefined)?.deleted === true
  return (
    <section className="workout-page">
      <header className="workout-page-header">
        <h1>История</h1>
        {!empty && <Button className="workout-create-action" onClick={startWorkout}>Записать тренировку</Button>}
      </header>
      {deleted && <Notice tone="success">Тренировка удалена</Notice>}
      {!query.data && query.isPending && <ContentState state="loading" title="Загружаем историю…" message="Данные появятся после загрузки." />}
      {!query.data && query.isError && <ContentState state="error" title="Не удалось загрузить историю"
        message="Проверьте соединение и повторите." action={<Button tone="text" onClick={() => void query.refetch()}>Повторить</Button>} />}
      {empty && <div className="workout-empty">
        <ContentState state="empty" title="Пока нет тренировок" message="Запишите первую тренировку." />
        <Button onClick={startWorkout}>Записать тренировку</Button>
      </div>}
      {query.data && query.isFetching && !query.isFetchingNextPage && <ContentState state="loading"
        title="Обновляем историю…" message="Показанные записи остаются доступны." />}
      {query.data && query.isRefetchError && !query.isFetchNextPageError && <ContentState state="refresh-error"
        title="Не удалось обновить историю" message="Показанные записи остаются доступны."
        action={<Button tone="text" onClick={() => void query.refetch()}>Повторить</Button>} />}
      {items.length > 0 && <ul className="workout-history-list" aria-label="Тренировки">
        {items.map(item => {
          const { date, weekday, time } = formatStart(item.startedAt, timeZone)
          return (
            <li key={item.id}>
              <ListRow variant="link" id={`workout-${item.id}`} href={`/workouts/${item.id}`}
                title={`${date}, ${weekday}`} metadata={<time dateTime={item.startedAt}>{time}</time>}
                onClick={event => openWorkout(event, item.id)} />
            </li>
          )
        })}
      </ul>}
      {query.isFetchNextPageError
        ? <ContentState state="refresh-error" title="Не удалось загрузить другие тренировки" message="Показанные записи остаются доступны."
            action={<Button tone="text" loadingLabel={query.isFetchingNextPage ? 'Загружаем…' : undefined}
              onClick={() => void query.fetchNextPage()}>Повторить</Button>} />
        : query.hasNextPage && <Button className="workout-load-action" tone="secondary" disabled={query.isFetching && !query.isFetchingNextPage}
          loadingLabel={query.isFetchingNextPage ? 'Загружаем…' : undefined} onClick={() => void query.fetchNextPage()}>Загрузить ещё</Button>}
    </section>
  )
}

function MissingWorkout() {
  return <ContentState state="error" title="Тренировка недоступна" message="Вернитесь в историю."
    action={<Link to="/workouts" className="workout-text-link">В историю</Link>} />
}

function WorkoutReadState({ error, retry }: { error?: unknown; retry: () => void }) {
  return error
    ? <ContentState state="error" title="Не удалось загрузить тренировку" message="Проверьте соединение и повторите."
        action={<Button tone="text" onClick={retry}>Повторить</Button>} />
    : <ContentState state="loading" title="Загружаем тренировку…" message="Данные появятся после загрузки." />
}

type DeleteState = 'closed' | 'confirm' | 'deleting' | 'error' | 'unknown' | 'checking' | 'check-error' | 'available'
function SavedWorkoutResults({ workout, exerciseApi }: { workout: Workout; exerciseApi: ExerciseApi }) {
  const exercises = useExercises(exerciseApi)
  const categories = useExerciseCategories(exerciseApi)
  const categoriesByExercise = useMemo(() => {
    const labels = new Map(categories.data?.map(category => [category.id, category.name]))
    const result = new Map<string, string>()
    for (const exercise of exercises.data ?? []) {
      const label = labels.get(exercise.categoryId)
      if (label) result.set(exercise.id, label)
    }
    return result
  }, [categories.data, exercises.data])
  return <WorkoutResults workout={workout} categoriesByExercise={categoriesByExercise} />
}

export function WorkoutDetailsPage(props: CatalogProps) {
  const { workoutId = '' } = useParams()
  return <WorkoutDetails key={workoutId} id={workoutId} {...props} />
}

function WorkoutDetails({ api, exerciseApi, timeZone, id }: CatalogProps & { id: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  const client = useQueryClient()
  const valid = uuidPattern.test(id)
  const [unavailable, setUnavailable] = useState(false)
  const [deleteState, setDeleteState] = useState<DeleteState>('closed')
  const pending = useRef(false)
  const alive = useRef(true)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [actionsOpen, setActionsOpen] = useState(false)
  const actionsRef = useRef<HTMLDivElement>(null)
  const actionsTrigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!actionsOpen) return
    function dismiss(event: PointerEvent | FocusEvent) {
      if (event.target instanceof Node && !actionsRef.current?.contains(event.target)) setActionsOpen(false)
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setActionsOpen(false)
        actionsTrigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [actionsOpen])
  const checkRef = useRef<HTMLButtonElement>(null)
  const query = useWorkout(api, id, valid && !unavailable)
  const workout = query.data
  const missing = !valid || unavailable || isMissing(query.error)
  const back = returnFrom(location.state)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  function markUnavailable() {
    if (alive.current) {
      setUnavailable(true)
      setDeleteState('closed')
    }
    client.removeQueries({ queryKey: workoutDetailQueryKey(id) })
    void refreshLists(client)
  }

  useEffect(() => {
    // If a background read discovers removal, discard the cached snapshot as
    // well. The initial 404 with no cached data needs no list invalidation.
    if (workout && isMissing(query.error) && !pending.current && !unavailable) {
      setUnavailable(true)
      client.removeQueries({ queryKey: workoutDetailQueryKey(id) })
      void refreshLists(client)
    }
  }, [workout, query.error, unavailable, client, id])

  async function removeWorkout() {
    if (pending.current) return
    pending.current = true
    setDeleteState('deleting')
    try {
      await api.deleteWorkout(id)
      await client.cancelQueries({ queryKey: workoutDetailQueryKey(id) })
      if (alive.current) {
        setUnavailable(true)
        setDeleteState('closed')
      }
      client.removeQueries({ queryKey: workoutDetailQueryKey(id) })
      await refreshLists(client)
      if (alive.current) void navigate('/workouts', { replace: true, state: { deleted: true } satisfies ReturnState })
    } catch (error) {
      if (abortError(error) || !alive.current) return
      if (isMissing(error)) markUnavailable()
      // A 5xx can be returned by a gateway after the server committed the
      // deletion. Require verification even when it has a recognized code.
      else setDeleteState(error instanceof ApiError && error.status >= 400 && error.status < 500 && error.code !== 'unknown'
        ? 'error' : 'unknown')
    } finally {
      pending.current = false
    }
  }

  async function checkWorkout() {
    if (pending.current) return
    pending.current = true
    setDeleteState('checking')
    try {
      // Invalidate any old in-flight read, then require a fresh server response.
      await client.cancelQueries({ queryKey: workoutDetailQueryKey(id) })
      const current = await client.fetchQuery({
        queryKey: workoutDetailQueryKey(id), queryFn: ({ signal }) => api.getWorkout(id, signal),
        staleTime: 0, retry: false, networkMode: 'always',
      })
      client.setQueryData(workoutDetailQueryKey(id), current)
      if (alive.current) setDeleteState('available')
    } catch (error) {
      if (abortError(error) || !alive.current) return
      if (isMissing(error)) markUnavailable()
      else setDeleteState('check-error')
    } finally {
      pending.current = false
    }
  }

  function closeDialog() {
    if (pending.current || deleteState === 'unknown' || deleteState === 'check-error') return
    setDeleteState('closed')
    actionsTrigger.current?.focus()
  }

  const start = workout ? formatStart(workout.startedAt, timeZone) : undefined
  const verifying = ['unknown', 'checking', 'check-error'].includes(deleteState)
  const busy = deleteState === 'deleting' || deleteState === 'checking'
  // Move focus to the only valid action when the initial confirmation is
  // replaced with unknown-result recovery.
  useEffect(() => {
    if (deleteState === 'unknown' || deleteState === 'check-error') checkRef.current?.focus()
  }, [deleteState])

  return <section className="workout-page workout-details" data-delete-state={deleteState}>
    <header className="workout-detail-header">
      <h1>Тренировка</h1>
      {!missing && workout && start && <time dateTime={workout.startedAt} title={timeZone}>
        {start.date}, {start.weekday} · {start.time}
      </time>}
    </header>
    <div className="workout-toolbar">
      <Button className="workout-back-action" tone="text" onClick={() => void navigate(back)}>
        <Icon name="chevron-left" size="small" /> Назад
      </Button>
      {!missing && workout && start && <div className="workout-toolbar-actions">
        <Button className="workout-edit-action" tone="secondary"
          onClick={() => void navigate(`/workouts/${id}/edit`, { state: { from: back } satisfies ReturnState })}>
          <Icon name="pencil" size="small" /> Редактировать
        </Button>
        <div ref={actionsRef} className="workout-more">
          <IconButton ref={actionsTrigger} label="Дополнительные действия" title="Дополнительные действия"
            aria-expanded={actionsOpen} aria-controls="workout-more-actions"
            icon={<Icon name="ellipsis-vertical" />} onClick={() => setActionsOpen(open => !open)} />
          <div id="workout-more-actions" hidden={!actionsOpen} className="workout-more-actions">
            <Button tone="text" onClick={() => {
              actionsTrigger.current?.focus()
              setActionsOpen(false)
              setDeleteState('confirm')
            }}>Удалить тренировку</Button>
          </div>
        </div>
      </div>}
    </div>
    {missing ? <MissingWorkout /> : !workout || !start
      ? <WorkoutReadState error={query.error} retry={() => void query.refetch()} />
      : <>
        {query.isRefetchError && deleteState === 'closed' && <ContentState state="refresh-error" title="Не удалось обновить тренировку"
          action={<Button tone="text" onClick={() => void query.refetch()}>Повторить</Button>} />}
        <SavedWorkoutResults workout={workout} exerciseApi={exerciseApi} />
        {deleteState !== 'closed' && <Dialog open layout="wide" initialFocusRef={cancelRef}
          closeOnEscape={!busy && !verifying} onClose={closeDialog}
          title={verifying ? 'Проверьте, удалилась ли тренировка' : deleteState === 'available' ? 'Тренировка ещё доступна' : 'Удалить тренировку?'}
          actions={verifying
            ? <Button ref={checkRef} className="workout-check-action" loadingLabel={busy ? 'Проверяем…' : undefined}
                onClick={() => void checkWorkout()}>Проверить тренировку</Button>
            : deleteState === 'available'
              ? <><Button tone="danger" onClick={() => void removeWorkout()}>Удалить</Button><Button tone="secondary" onClick={closeDialog}>Закрыть</Button></>
              : <><Button ref={cancelRef} tone="secondary" disabled={busy} onClick={closeDialog}>Отмена</Button>
                  <Button tone="danger" loadingLabel={busy ? 'Удаляем…' : undefined} onClick={() => void removeWorkout()}>Удалить</Button></>}>
          <p className={verifying || deleteState === 'available' ? 'workout-dialog-description' : undefined}>
            Тренировка {start.date} в {start.time}{verifying || deleteState === 'available' ? '.' : ', её упражнения и подходы будут удалены.'}
          </p>
          {deleteState === 'error' && <Notice tone="error" role="alert">Не удалось удалить тренировку</Notice>}
          {(deleteState === 'unknown' || deleteState === 'checking') && <Notice tone="error" role="alert">Сервер не подтвердил удаление.</Notice>}
          {deleteState === 'check-error' && <Notice tone="error" role="alert">Не удалось проверить тренировку. Повторите проверку.</Notice>}
          {deleteState === 'available' && <Notice tone="error" role="alert">Запись ещё доступна. Можно повторить удаление.</Notice>}
        </Dialog>}
      </>}
  </section>
}

export function NewWorkoutPage({ api, exerciseApi, timeZone }: CatalogProps) {
  const client = useQueryClient()
  const navigate = useNavigate()
  function onSaved(workout: Workout) {
    cacheSavedWorkout(client, workout)
    void navigate(`/workouts/${workout.id}`, { replace: true, state: { from: '/workouts' } satisfies ReturnState })
  }
  return <WorkoutEditor api={api} exerciseApi={exerciseApi} timeZone={timeZone}
    onSaved={onSaved} onCancel={() => void navigate('/workouts')} />
}

export function EditWorkoutPage(props: CatalogProps) {
  const { workoutId = '' } = useParams()
  return <WorkoutEdit key={workoutId} id={workoutId} {...props} />
}

function WorkoutEdit({ id, api, exerciseApi, timeZone }: CatalogProps & { id: string }) {
  const client = useQueryClient()
  const location = useLocation()
  const navigate = useNavigate()
  const valid = uuidPattern.test(id)
  const query = useWorkout(api, id, valid)
  const [loaded, setLoaded] = useState<{ workout: Workout; restoreFocus: boolean }>()
  const loadingRegion = useRef<HTMLElement>(null)
  useEffect(() => {
    // Do not initialize a draft from a cached snapshot. A fresh response may
    // include an edit made in a different tab since the detail screen opened.
    if (!loaded && query.isFetchedAfterMount && query.isSuccess && !query.isFetching && query.data) {
      // Transfer focus only if the loading view currently owns it. The editor
      // replaces that view; without a handoff the browser focuses the body.
      setLoaded({ workout: query.data, restoreFocus: loadingRegion.current?.contains(document.activeElement) ?? false })
    }
  }, [loaded, query.isFetchedAfterMount, query.isSuccess, query.isFetching, query.data])
  const from = returnFrom(location.state)
  const details = `/workouts/${id}`
  function onSaved(workout: Workout) {
    cacheSavedWorkout(client, workout)
    void navigate(details, { replace: true, state: { from } satisfies ReturnState })
  }
  function onCancel() {
    void navigate(details, { replace: true, state: { from } satisfies ReturnState })
  }

  if (!loaded) return <section className="workout-page" ref={loadingRegion}>
    <h1 tabIndex={-1}>Редактирование тренировки</h1>
    {!valid || (query.isFetchedAfterMount && isMissing(query.error))
      ? <MissingWorkout />
      : <>
        <WorkoutReadState error={query.isFetchedAfterMount && !query.isFetching ? query.error : undefined} retry={() => void query.refetch()} />
        <Button tone="text" onClick={onCancel}>Назад</Button>
      </>}
  </section>
  // A background read must never throw away an already-open draft.
  return <>
    {isMissing(query.error) && <Notice className="workout-edit-unavailable" tone="error" role="alert">
      Тренировка больше недоступна. Ваш черновик сохранён; сохранить изменения в этой записи не получится.
    </Notice>}
    <WorkoutEditor api={api} exerciseApi={exerciseApi} timeZone={timeZone} workout={loaded.workout}
      focusHeadingOnMount={loaded.restoreFocus} onSaved={onSaved} onCancel={onCancel} />
  </>
}
