import { useQuery } from '@tanstack/react-query'
import type { CreateExerciseInput, Exercise, ExerciseCategory, ExerciseHistory, ExerciseHistoryQuery } from '../../shared/api'

export type ExerciseApi = {
  listCategories: (signal?: AbortSignal) => Promise<ExerciseCategory[]>
  listExercises: (categoryId?: string, signal?: AbortSignal) => Promise<Exercise[]>
  listExerciseHistory: (exerciseId: string, query: ExerciseHistoryQuery, signal?: AbortSignal) => Promise<ExerciseHistory>
  createExercise: (body: CreateExerciseInput) => Promise<Exercise>
}

export const categoryQueryKey = ['exercise-categories'] as const
export const exerciseHistoryQueryKey = ['exercise-history'] as const
export const exerciseQueryKey = ['exercises'] as const

export function useExerciseCategories(api: ExerciseApi) {
  return useQuery({
    queryKey: categoryQueryKey,
    queryFn: ({ signal }) => api.listCategories(signal),
    retry: false,
    networkMode: 'always',
  })
}

export function useExercises(api: ExerciseApi, categoryId?: string) {
  return useQuery({
    queryKey: [...exerciseQueryKey, categoryId ?? null],
    queryFn: ({ signal }) => api.listExercises(categoryId, signal),
    retry: false,
    networkMode: 'always',
  })
}

export const exerciseTypeLabels = {
  strength: 'Силовое',
  cardio: 'Кардио',
} as const

export const exerciseScopeLabels = {
  preset: 'Общий',
  personal: 'Личный',
} as const
