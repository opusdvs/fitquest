import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { exerciseHistoryQueryKey, isExerciseId, type ExerciseApi } from '../../entities/exercise'
import { cacheWorkout, refreshWorkoutLists, isWorkoutId, useWorkout, workoutDetailQueryKey, type WorkoutApi } from '../../entities/workout'
import { ApiError, type Workout } from '../../shared/api'
import { formatWorkoutTime } from '../../shared/lib/workout-time'
import { Button, ContentState, Dialog, Notice } from '../../shared/ui'
import { WorkoutEditor } from '../../widgets/workout-editor'
import './styles.css'

type Props = { api: WorkoutApi; timeZone: string }
type CatalogProps = Props & { exerciseApi: ExerciseApi }

type ReturnState = { from?: string }

function formatStart(startedAt: string, timeZone: string) {
  const instant = new Date(startedAt)
  const localDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone }).format(instant)
  const yearFormat = new Intl.DateTimeFormat('ru-RU', { year: 'numeric', timeZone })
  const year = yearFormat.format(instant)
  const date = year === yearFormat.format(new Date()) ? localDate : `${localDate} ${year}`
  const time = formatWorkoutTime(startedAt, timeZone)
  return { date, time }
}

function returnFrom(state: unknown): string {
  const from = (state as ReturnState | undefined)?.from
  // Allow return to a calendar date or exercise card; no arbitrary redirects.
  return typeof from === 'string' && (/^\/calendar(?:\?[^#]*)?$/.test(from) || (from.startsWith('/exercises/') && isExerciseId(from.slice('/exercises/'.length)))) ? from : '/calendar'
}

function isMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}

function abortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function refreshLists(client: QueryClient) {
  await Promise.all([
    refreshWorkoutLists(client),
    (async () => {
      await client.cancelQueries({ queryKey: exerciseHistoryQueryKey })
      await client.resetQueries({ queryKey: exerciseHistoryQueryKey })
    })(),
  ])
}

function cacheSavedWorkout(client: QueryClient, workout: Workout) {
  const saved = cacheWorkout(client, workout)
  void refreshLists(client)
  return saved
}

function MissingWorkout() {
  return <ContentState state="error" title="Тренировка недоступна" message="Вернитесь в календарь."
    action={<Link to="/calendar" className="workout-text-link">В календарь</Link>} />
}

function WorkoutReadState({ error, retry }: { error?: unknown; retry: () => void }) {
  return error
    ? <ContentState state="error" title="Не удалось загрузить тренировку" message="Проверьте соединение и повторите."
        action={<Button tone="text" onClick={retry}>Повторить</Button>} />
    : <ContentState state="loading" title="Загружаем тренировку…" message="Данные появятся после загрузки." />
}

type DeleteState = 'closed' | 'confirm' | 'deleting' | 'error' | 'unknown' | 'checking' | 'check-error' | 'available'
export function WorkoutDetailsPage(props: CatalogProps) {
  const { workoutId = '' } = useParams()
  return <WorkoutDetails key={workoutId} id={workoutId} {...props} />
}

function WorkoutDetails({ api, exerciseApi, timeZone, id }: CatalogProps & { id: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  const client = useQueryClient()
  const valid = isWorkoutId(id)
  const [unavailable, setUnavailable] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const deleteOpener = useRef<HTMLElement | null>(null)
  const [deleteState, setDeleteState] = useState<DeleteState>('closed')
  const pending = useRef(false)
  const alive = useRef(true)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const loadingRegion = useRef<HTMLElement>(null)
  const [draftSource, setDraftSource] = useState<Workout>()
  const [editing, setEditing] = useState(false)
  const [editorVersion, setEditorVersion] = useState(0)
  const [feedback, setFeedback] = useState('')
  const restoreFocus = useRef(false)
  const checkRef = useRef<HTMLButtonElement>(null)
  const query = useWorkout(api, id, valid && !unavailable)
  const missing = !valid || unavailable || (!draftSource && isMissing(query.error))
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
    if (editing || deleteState !== 'closed' || unavailable || !query.isFetchedAfterMount || query.isFetching) return
    if (query.isSuccess && query.data !== draftSource) {
      if (draftSource) {
        setEditorVersion(version => version + 1)
        setFeedback('')
      }
      restoreFocus.current = loadingRegion.current?.contains(document.activeElement) ?? false
      setDraftSource(query.data)
    } else if (query.data && isMissing(query.error)) {
      setUnavailable(true)
      client.removeQueries({ queryKey: workoutDetailQueryKey(id) })
      void refreshLists(client)
    }
  }, [draftSource, editing, deleteState, unavailable, query.isFetchedAfterMount, query.isFetching, query.isSuccess, query.data, query.error, client, id])

  function onSaved(saved: Workout) {
    setDraftSource(cacheSavedWorkout(client, saved))
    setFeedback('Изменения сохранены')
  }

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
      if (alive.current) setDeleted(true)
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

  useEffect(() => {
    if (deleted) void navigate(back.startsWith('/calendar') ? back : '/calendar', { replace: true, state: { deleted: true } })
  }, [deleted, navigate, back])

  useEffect(() => {
    if (deleteState === 'closed') {
      deleteOpener.current?.focus()
      deleteOpener.current = null
    }
  }, [deleteState])

  function confirmDelete() {
    deleteOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setDeleteState('confirm')
  }

  function closeDialog() {
    if (pending.current || deleteState === 'unknown' || deleteState === 'check-error') return
    setDeleteState('closed')
  }

  const start = draftSource && formatStart(draftSource.startedAt, timeZone)
  const verifying = ['unknown', 'checking', 'check-error'].includes(deleteState)
  const busy = deleteState === 'deleting' || deleteState === 'checking'
  // Move focus to the only valid action when the initial confirmation is
  // replaced with unknown-result recovery.
  useEffect(() => {
    if (deleteState === 'unknown' || deleteState === 'check-error') checkRef.current?.focus()
  }, [deleteState])

  if (missing || !draftSource || !start) return <section className="workout-page workout-details" ref={loadingRegion}>
    <h1 className="fq-visually-hidden" tabIndex={-1}>Тренировка</h1>
    {missing ? <MissingWorkout /> : <>
      <WorkoutReadState error={query.isFetchedAfterMount && !query.isFetching ? query.error : undefined} retry={() => void query.refetch()} />
      <Button tone="text" onClick={() => void navigate(back)}>Назад</Button>
    </>}
  </section>

  return <div className="workout-details" data-delete-state={deleteState}>
    {isMissing(query.error)
      ? <Notice tone="error" role="alert">Тренировка больше недоступна. Ваш черновик сохранён; сохранить изменения в этой записи не получится.</Notice>
      : query.isRefetchError && deleteState === 'closed' && <ContentState state="refresh-error" title="Не удалось обновить тренировку"
          action={<Button tone="text" onClick={() => void query.refetch()}>Повторить</Button>} />}
    <WorkoutEditor key={editorVersion} workout={draftSource} api={api} exerciseApi={exerciseApi} timeZone={timeZone}
      onEditingChange={setEditing} savedFeedback={feedback} focusHeadingOnMount={restoreFocus.current}
      onBack={() => void navigate(back)} onSaved={onSaved} onDelete={confirmDelete} />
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
  </div>
}

export function WorkoutEditRedirect() {
  const { workoutId } = useParams()
  const location = useLocation()
  return <Navigate replace to={`/workouts/${encodeURIComponent(workoutId ?? '')}`} state={location.state} />
}
