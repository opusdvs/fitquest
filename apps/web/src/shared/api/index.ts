import { createBrowserApiClient, type components, type operations } from '@fitquest/api-client'

export type Profile = components['schemas']['Profile']
export type Credentials = components['schemas']['LoginInput']
export type ExerciseCategory = components['schemas']['ExerciseCategory']
export type Exercise = components['schemas']['Exercise']
export type ExerciseDetails = components['schemas']['ExerciseDetails']
export type ExerciseFilters = NonNullable<operations['listExercises']['parameters']['query']>
export type ExerciseEquipment = components['schemas']['ExerciseEquipment']
export type ExerciseMovementType = components['schemas']['ExerciseMovementType']
export type ExerciseHistory = components['schemas']['ExerciseHistory']
export type ExerciseHistoryEntry = components['schemas']['ExerciseHistoryEntry']
export type ExerciseHistoryQuery = NonNullable<operations['listExerciseHistory']['parameters']['query']>
export type CreateExerciseInput = components['schemas']['CreateExerciseInput']

export type Workout = components['schemas']['Workout']
export type WorkoutExercise = components['schemas']['WorkoutExercise']
export type WorkoutSet = components['schemas']['WorkoutSet']
export type WorkoutSummary = components['schemas']['WorkoutSummary']
export type WorkoutHistory = components['schemas']['WorkoutHistory']
export type CalendarMonth = components['schemas']['CalendarMonth']
export type CreateWorkoutInput = components['schemas']['CreateWorkoutInput']
export type ReplaceWorkoutInput = components['schemas']['ReplaceWorkoutInput']

export class ApiError extends Error {
  readonly code: string
  readonly fieldErrors: components['schemas']['FieldError'][]
  readonly retryAfter?: number

  constructor(readonly status: number, error: components['schemas']['Error'] | undefined, retryAfter?: string | null) {
    super(error?.message ?? 'Не удалось выполнить запрос. Попробуйте ещё раз.')
    this.name = 'ApiError'
    this.code = typeof error?.code === 'string' ? error.code : 'unknown'
    this.fieldErrors = Array.isArray(error?.fieldErrors) ? error.fieldErrors : []
    if (retryAfter && /^\d+$/.test(retryAfter)) {
      const seconds = Number(retryAfter)
      if (Number.isSafeInteger(seconds) && seconds <= 2_147_483) this.retryAfter = seconds
    }
  }
}

const client = createBrowserApiClient()

async function send<T>(request: Promise<{
  data?: T
  error?: components['schemas']['Error']
  response: Response
}>, status: number): Promise<T> {
  const { data, error, response } = await request.catch((cause: unknown) => {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError(0, undefined)
  })
  if (response.status !== status || (status !== 204 && data == null)) {
    throw new ApiError(response.status, error, response.headers.get('Retry-After'))
  }
  return data as T
}

function bearer(token: string, signal?: AbortSignal) {
  return { headers: { Authorization: `Bearer ${token}` }, signal }
}

export const accountApi = {
  register: (body: Credentials) => send(client.POST('/auth/register', { body }), 201),
  login: (body: Credentials) => send(client.POST('/auth/login', { body }), 200),
  refresh: () => send(client.POST('/auth/refresh'), 200),
  logout: async () => { await send(client.POST('/auth/logout'), 204) },
  profile: (token: string, signal?: AbortSignal) =>
    send(client.GET('/profile', bearer(token, signal)), 200),
  updateProfile: (timeZone: string, token: string, signal?: AbortSignal) =>
    send(client.PATCH('/profile', { ...bearer(token, signal), body: { timeZone } }), 200),
}

export const exerciseApi = {
  listCategories: (token: string, signal?: AbortSignal) =>
    send(client.GET('/exercise-categories', bearer(token, signal)), 200),
  listExercises: (query: ExerciseFilters, token: string, signal?: AbortSignal) =>
    send(client.GET('/exercises', {
      ...bearer(token, signal),
      params: { query },
    }), 200),
  getExerciseDetails: (exerciseId: string, token: string, signal?: AbortSignal) =>
    send(client.GET('/exercises/{exerciseId}', {
      ...bearer(token, signal), params: { path: { exerciseId } },
    }), 200),
  listExerciseHistory: (exerciseId: string, query: ExerciseHistoryQuery, token: string, signal?: AbortSignal) =>
    send(client.GET('/exercises/{exerciseId}/history', {
      ...bearer(token, signal), params: { path: { exerciseId }, query },
    }), 200),
  createExercise: (body: CreateExerciseInput, token: string, signal?: AbortSignal) =>
    send(client.POST('/exercises', { ...bearer(token, signal), body }), 201),
  setFavorite: async (exerciseId: string, favorite: boolean, token: string, signal?: AbortSignal) => {
    const options = { ...bearer(token, signal), params: { path: { exerciseId } } }
    if (favorite) await send(client.PUT('/exercises/{exerciseId}/favorite', options), 204)
    else await send(client.DELETE('/exercises/{exerciseId}/favorite', options), 204)
  },
}

export const workoutApi = {
  getCalendarMonth: (month: string, token: string, signal?: AbortSignal) =>
    send(client.GET('/calendar', {
      ...bearer(token, signal), params: { query: { month } },
    }), 200),
  listWorkouts: (cursor: string | undefined, token: string, signal?: AbortSignal) =>
    send(client.GET('/workouts', {
      ...bearer(token, signal),
      params: { query: cursor === undefined ? {} : { cursor } },
    }), 200),
  getWorkout: (workoutId: string, token: string, signal?: AbortSignal) =>
    send(client.GET('/workouts/{workoutId}', {
      ...bearer(token, signal), params: { path: { workoutId } },
    }), 200),
  createWorkout: (body: CreateWorkoutInput, token: string, signal?: AbortSignal) =>
    send(client.POST('/workouts', { ...bearer(token, signal), body }), 201),
  replaceWorkout: (workoutId: string, body: ReplaceWorkoutInput, token: string, signal?: AbortSignal) =>
    send(client.PATCH('/workouts/{workoutId}', {
      ...bearer(token, signal), params: { path: { workoutId } }, body,
    }), 200),
  deleteWorkout: async (workoutId: string, token: string, signal?: AbortSignal) => {
    await send(client.DELETE('/workouts/{workoutId}', {
      ...bearer(token, signal), params: { path: { workoutId } },
    }), 204)
  },
}
