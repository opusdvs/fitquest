import { useQuery } from '@tanstack/react-query'
import type { CreateExerciseInput, Exercise, ExerciseCategory, ExerciseDetails, ExerciseEquipment, ExerciseFilters, ExerciseHistory, ExerciseHistoryQuery, ExerciseMovementType } from '../../shared/api'

export type ExerciseApi = {
  listCategories: (signal?: AbortSignal) => Promise<ExerciseCategory[]>
  listExercises: (filters: ExerciseFilters, signal?: AbortSignal) => Promise<Exercise[]>
  getExerciseDetails: (exerciseId: string, signal?: AbortSignal) => Promise<ExerciseDetails>
  listExerciseHistory: (exerciseId: string, query: ExerciseHistoryQuery, signal?: AbortSignal) => Promise<ExerciseHistory>
  createExercise: (body: CreateExerciseInput) => Promise<Exercise>
  setFavorite: (exerciseId: string, favorite: boolean) => Promise<void>
}

export const categoryQueryKey = ['exercise-categories'] as const
export const exerciseHistoryQueryKey = ['exercise-history'] as const
export const exerciseDetailQueryKey = (id: string) => ['exercise-detail', id] as const
export const exerciseCatalogViewQueryKey = ['exercise-catalog-view'] as const
export type ExerciseCatalogView = { search: string; scroll: number; selected: string }

export function useExerciseDetails(api: ExerciseApi, id: string, enabled = true) {
  return useQuery({
    queryKey: exerciseDetailQueryKey(id),
    queryFn: ({ signal }) => api.getExerciseDetails(id, signal),
    enabled,
    retry: false,
    networkMode: 'always',
  })
}

export const exerciseQueryKey = ['exercises'] as const

export function useExerciseCategories(api: ExerciseApi) {
  return useQuery({
    queryKey: categoryQueryKey,
    queryFn: ({ signal }) => api.listCategories(signal),
    retry: false,
    networkMode: 'always',
  })
}

export function useExercises(api: ExerciseApi, filters: ExerciseFilters, enabled = true) {
  const query = { ...filters, q: filters.q?.trim() || undefined }
  return useQuery({
    queryKey: [...exerciseQueryKey, query],
    queryFn: ({ signal }) => api.listExercises(query, signal),
    enabled,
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

export const exerciseEquipmentLabels = {
  barbell: 'Штанга',
  dumbbell: 'Гантели',
  kettlebell: 'Гири',
  machine: 'Тренажёры',
  cable: 'Кроссовер',
  smith: 'Смит',
  band: 'Резинки',
  bodyweight: 'Собственный вес',
} as const satisfies Record<ExerciseEquipment, string>

export const exerciseMovementLabels = {
  single_joint: 'Односуставное',
  multi_joint: 'Многосуставное',
} as const satisfies Record<ExerciseMovementType, string>

export function hasAdvancedExerciseFilters(filters: ExerciseFilters) {
  return Boolean(filters.categoryId || filters.equipment || filters.type || filters.movementType)
}

export function hasExerciseFilters(filters: ExerciseFilters) {
  return Boolean(filters.q || filters.favoritesOnly || hasAdvancedExerciseFilters(filters))
}
