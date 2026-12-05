import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CalendarMonth, CreateWorkoutInput, ReplaceWorkoutInput, Workout, WorkoutHistory } from '../../shared/api'

export type WorkoutApi = {
  listWorkouts: (cursor?: string, signal?: AbortSignal) => Promise<WorkoutHistory>
  getWorkout: (id: string, signal?: AbortSignal) => Promise<Workout>
  createWorkout: (body: CreateWorkoutInput) => Promise<Workout>
  replaceWorkout: (id: string, body: ReplaceWorkoutInput) => Promise<Workout>
  deleteWorkout: (id: string) => Promise<void>
}

export type CalendarApi = {
  getCalendarMonth: (month: string, signal?: AbortSignal) => Promise<CalendarMonth>
}

export type CalendarView = { search: string; workoutId?: string }

const workoutIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isWorkoutId(id: unknown): id is string {
  return typeof id === 'string' && workoutIdPattern.test(id)
}

export const workoutDetailQueryKey = (id: string) => ['workouts', 'detail', id] as const
export const calendarQueryKey = ['calendar'] as const
export const calendarViewQueryKey = ['calendar-view'] as const

export function useCalendarMonth(api: CalendarApi, month: string, timeZone: string) {
  const client = useQueryClient()
  const queryKey = [...calendarQueryKey, month, timeZone] as const
  return useQuery<CalendarMonth | null>({
    queryKey,
    queryFn: async ({ signal }) => {
      const result = await api.getCalendarMonth(month, signal)
      // The server may observe a profile change from another tab before we do.
      if (result.month !== month || result.timeZone !== timeZone) {
        // Do not restore contradicted cached data if a subsequent retry fails.
        if (!signal.aborted) {
          if (result.timeZone !== timeZone) {
            client.setQueriesData({ queryKey: calendarQueryKey, predicate: query => query.queryKey[2] === timeZone }, null)
          } else client.setQueryData(queryKey, null)
        }
        throw new Error('Данные календаря изменились. Повторите запрос.')
      }
      return result
    },
    retry: false,
    networkMode: 'always',
  })
}

export function useWorkout(api: WorkoutApi, id: string, enabled = true) {
  return useQuery({
    queryKey: workoutDetailQueryKey(id),
    queryFn: ({ signal }) => api.getWorkout(id, signal),
    enabled,
    refetchOnMount: 'always',
    retry: false,
    networkMode: 'always',
  })
}

export async function refreshWorkoutLists(client: QueryClient) {
  await client.cancelQueries({ queryKey: calendarQueryKey })
  await client.invalidateQueries({ queryKey: calendarQueryKey })
}

export function cacheWorkout(client: QueryClient, workout: Workout) {
  void client.cancelQueries({ queryKey: workoutDetailQueryKey(workout.id) })
  return client.setQueryData<Workout>(workoutDetailQueryKey(workout.id), workout) ?? workout
}
