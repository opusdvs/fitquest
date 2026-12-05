import { Temporal } from '@js-temporal/polyfill'
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { cacheWorkout, calendarQueryKey, calendarViewQueryKey, refreshWorkoutLists, isWorkoutId, type CalendarView, type WorkoutApi } from '../../entities/workout'
import { ApiError, type CreateWorkoutInput, type Workout } from '../../shared/api'
import { Notice } from '../../shared/ui'

const mutationKey = ['create-workout'] as const

export function initialWorkoutTime(now: string, timeZone: string, date?: string): string | undefined {
  if (!date) return now
  try {
    const local = Temporal.Instant.from(now).toZonedDateTimeISO(timeZone)
    const day = Temporal.PlainDate.from(date)
    const time = local.toPlainTime().round({ smallestUnit: 'minute', roundingMode: 'trunc' })
    const candidate = day.toPlainDateTime(time).toZonedDateTime(timeZone, { disambiguation: 'compatible' })
    const instant = candidate.toInstant()
    const year = instant.toZonedDateTimeISO('UTC').year
    if (!candidate.toPlainDate().equals(day) || year < 1 || year > 9999) return undefined
    return instant.toString()
  } catch {
    return undefined
  }
}

function confirmedWorkout(workout: Workout, exerciseId?: string) {
  if (!workout || !isWorkoutId(workout.id) || typeof workout.startedAt !== 'string'
    || !Array.isArray(workout.exercises) || workout.exercises.length !== (exerciseId ? 1 : 0)) return false
  if (exerciseId && (workout.exercises[0]?.exerciseId !== exerciseId || workout.exercises[0].sets.length !== 0)) return false
  try {
    const year = Temporal.Instant.from(workout.startedAt).toZonedDateTimeISO('UTC').year
    return year >= 1 && year <= 9999
  } catch {
    return false
  }
}

type Failure = 'rejected' | 'unknown' | 'date'

export function useCreateWorkout(api: Pick<WorkoutApi, 'createWorkout'>, timeZone: string, from: string, date?: string, exerciseId?: string) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const { key: locationKey } = useLocation()
  const scope = useRef<object | undefined>(undefined)
  const attempt = useRef<CreateWorkoutInput | undefined>(undefined)
  const [failure, setFailure] = useState<Failure>()
  const pending = useIsMutating({ mutationKey }) > 0
  const mutation = useMutation({
    mutationKey,
    mutationFn: (body: CreateWorkoutInput) => api.createWorkout(body),
    retry: false,
    networkMode: 'always',
  })

  useLayoutEffect(() => {
    scope.current = { client, from, date, timeZone, locationKey, exerciseId }
    attempt.current = undefined
    setFailure(undefined)
    return () => { scope.current = undefined }
  }, [client, from, date, timeZone, locationKey, exerciseId])

  async function create() {
    if (!scope.current || client.isMutating({ mutationKey }) > 0) return
    const token = scope.current
    const startedAt = attempt.current?.startedAt ?? initialWorkoutTime(new Date().toISOString(), timeZone, date)
    if (!startedAt) {
      setFailure('date')
      return
    }
    const body: CreateWorkoutInput = { startedAt, exercises: exerciseId ? [{ exerciseId, sets: [] }] : [] }
    attempt.current = body
    setFailure(undefined)

    try {
      const workout = await mutation.mutateAsync(body)
      if (!confirmedWorkout(workout, exerciseId)) throw new Error('Сервер не подтвердил создание тренировки.')
      cacheWorkout(client, workout)
      void refreshWorkoutLists(client)
      if (scope.current !== token) return
      if (date) {
        client.setQueryData(calendarViewQueryKey, { search: from.split('?')[1], workoutId: workout.id } satisfies CalendarView)
      }
      void navigate(`/workouts/${workout.id}`, { state: { from } })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      const unknown = !(error instanceof ApiError && error.status >= 400 && error.status < 500 && error.code !== 'unknown')
      if (unknown) {
        // The server may have committed the workout despite a lost response.
        // Keep any visible list while re-reading it, so recovery does not hide
        // the creation action or discard already loaded entries.
        void client.invalidateQueries({ queryKey: calendarQueryKey })
      }
      if (scope.current === token) setFailure(unknown ? 'unknown' : 'rejected')
    }
  }

  const attemptedDate = attempt.current?.startedAt
    ? Temporal.Instant.from(attempt.current.startedAt).toZonedDateTimeISO(timeZone).toPlainDate()
    : undefined
  const verifyUrl = attemptedDate
    ? `/calendar?month=${attemptedDate.toPlainYearMonth()}&day=${attemptedDate}`
    : '/calendar'
  const message = failure === 'unknown'
    ? <Notice tone="error" role="alert">Не удалось подтвердить создание тренировки. <a href={verifyUrl} target="_blank" rel="noopener noreferrer">Проверьте календарь (в новой вкладке)</a> перед повторной отправкой.</Notice>
    : failure === 'date'
      ? <Notice tone="error" role="alert">Не удалось определить время начала тренировки. Выберите другой день.</Notice>
      : failure === 'rejected'
        ? <Notice tone="error" role="alert">Не удалось создать тренировку. Повторите попытку.</Notice>
        : null

  return {
    create: () => void create(),
    loadingLabel: pending ? 'Создаём тренировку…' : undefined,
    message,
    retry: Boolean(failure && failure !== 'date'),
  }
}
