import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import type { CreateWorkoutInput, ReplaceWorkoutInput, Workout, WorkoutHistory } from '../../shared/api'

export type WorkoutApi = {
  listWorkouts: (cursor?: string, signal?: AbortSignal) => Promise<WorkoutHistory>
  getWorkout: (id: string, signal?: AbortSignal) => Promise<Workout>
  createWorkout: (body: CreateWorkoutInput) => Promise<Workout>
  replaceWorkout: (id: string, body: ReplaceWorkoutInput) => Promise<Workout>
  deleteWorkout: (id: string) => Promise<void>
}

export const historyViewQueryKey = ['workouts', 'history-view'] as const
export const workoutHistoryQueryKey = ['workouts', 'history'] as const
export const workoutDetailQueryKey = (id: string) => ['workouts', 'detail', id] as const

export function useWorkoutHistory(api: WorkoutApi) {
  return useInfiniteQuery({
    queryKey: workoutHistoryQueryKey,
    queryFn: ({ pageParam, signal }) => api.listWorkouts(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor,
    gcTime: Infinity,
    retry: false,
    networkMode: 'always',
  })
}

export function useWorkout(api: WorkoutApi, id: string, enabled = true) {
  return useQuery({
    queryKey: workoutDetailQueryKey(id),
    queryFn: ({ signal }) => api.getWorkout(id, signal),
    enabled,
    retry: false,
    networkMode: 'always',
  })
}
