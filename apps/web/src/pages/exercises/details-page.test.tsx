import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExerciseApi } from '../../entities/exercise'
import type { WorkoutApi } from '../../entities/workout'
import { ApiError, type Exercise, type ExerciseDetails, type Workout } from '../../shared/api'
import { ExercisesPage } from '.'
import { ExerciseDetailsPage } from './details-page'

const id = '00000000-0000-0000-0000-000000000001'
const relatedId = '00000000-0000-0000-0000-000000000002'
const personalId = '00000000-0000-0000-0000-000000000003'
const workoutId = '00000000-0000-0000-0000-000000000004'
const category = { id: '00000000-0000-0000-0000-000000000005', code: 'chest', name: 'Грудь' }
const first: Exercise = {
  id, categoryId: category.id, name: 'Жим лёжа', type: 'strength',
  scope: 'preset', equipment: ['barbell'], alternatives: ['Жим штанги'], favorite: false,
}
const related: Exercise = { ...first, id: relatedId, name: 'Жим гантелей', equipment: ['dumbbell'] }
const personal: Exercise = { ...first, id: personalId, scope: 'personal', name: 'Личное упражнение', equipment: [], alternatives: [] }
const description = 'Упражнение для грудных мышц.'
const details: ExerciseDetails = {
  exercise: first, category, description,
  primaryMuscles: ['Большая грудная мышца'], secondaryMuscles: ['Трицепс'],
  technique: ['Лягте на скамью.', 'Выполните жим.'],
  commonMistakes: ['Не отбивайте гриф от груди.'],
  relatedExercises: [{ id: relatedId, name: related.name }],
}
const workout: Workout = {
  id: workoutId, startedAt: '2026-12-03T10:00:00Z',
  exercises: [{ id: 'block', exerciseId: id, name: first.name, type: 'strength', sets: [] }],
}

function setup(path = `/exercises/${id}`, overrides: Partial<ExerciseApi> = {}, workoutOverrides: Partial<WorkoutApi> = {}, timeZone = 'UTC') {
  let exercises = [first, related, personal]
  const api: ExerciseApi = {
    listCategories: vi.fn(async () => [category]),
    listExercises: vi.fn(async filters => exercises.filter(item =>
      (!filters.q || item.name.includes(filters.q)) && (!filters.favoritesOnly || item.favorite))),
    getExerciseDetails: vi.fn(async exerciseId => {
      const item = exercises.find(exercise => exercise.id === exerciseId)
      if (!item) throw new ApiError(404, undefined)
      return exerciseId === id ? { ...details, exercise: item } : { exercise: item, category }
    }),
    listExerciseHistory: vi.fn(async () => ({ items: [] })),
    setFavorite: vi.fn(async (exerciseId, favorite) => {
      exercises = exercises.map(item => item.id === exerciseId ? { ...item, favorite } : item)
    }),
    createExercise: vi.fn(async () => personal),
    ...overrides,
  }
  const workoutApi: WorkoutApi = {
    createWorkout: vi.fn(async () => workout),
    listWorkouts: vi.fn(async () => ({ items: [] })),
    getWorkout: vi.fn(async () => workout),
    replaceWorkout: vi.fn(async () => workout),
    deleteWorkout: vi.fn(async () => undefined),
    ...workoutOverrides,
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([
    { path: '/exercises', element: <ExercisesPage api={api} /> },
    { path: '/exercises/:exerciseId', element: <ExerciseDetailsPage api={api} workoutApi={workoutApi} timeZone={timeZone} /> },
    { path: '/workouts/:workoutId', element: <h1>Тренировка</h1> },
  ], { initialEntries: [path] })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
  return { api, workoutApi, router }
}

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('exercise details', () => {
  it('shows the preset animation and keeps the text technique available', async () => {
    const animated = { ...first, id: '50fcfdbe-c90f-5eef-bc04-cc794b1f0330', name: 'Жим гантелей лёжа' }
    setup(`/exercises/${animated.id}`, {
      getExerciseDetails: vi.fn(async () => ({ ...details, exercise: animated })),
    })
    const video = await screen.findByLabelText(`Анимация: ${animated.name}`)
    const technique = screen.getByRole('heading', { name: 'Техника выполнения' }).closest('section')
    expect(video.getAttribute('aria-describedby')).toBe(technique?.id)
    expect(screen.getByText('Выполните жим.')).toBeTruthy()
    expect(screen.queryByText('Иллюстрации и видео пока недоступны.')).toBeNull()
  })

  it('opens the catalog card, preserves filters and toggles favorite in both views', async () => {
    const { router } = setup('/exercises?q=Жим')
    const link = await screen.findByRole('link', { name: /^Жим лёжа/ })
    fireEvent.click(link)
    await screen.findByRole('heading', { name: first.name, level: 1 })
    expect(screen.getByText(description)).toBeTruthy()
    expect(screen.getByText('Большая грудная мышца')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Техника выполнения' })).toBeTruthy()
    const star = screen.getByRole('button', { name: `Избранное: ${first.name}` })
    fireEvent.click(star)
    await waitFor(() => expect(star.getAttribute('aria-pressed')).toBe('true'))
    fireEvent.click(screen.getByRole('link', { name: related.name }))
    await screen.findByRole('heading', { name: related.name, level: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'К упражнениям' }))
    expect(await screen.findByRole('link', { name: /^Жим лёжа/ })).toBeTruthy()
    expect(router.state.location.search).toContain('q=')
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Жим')
    await waitFor(() => expect(screen.getByRole('button', { name: `Избранное: ${first.name}` }).getAttribute('aria-pressed')).toBe('true'))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: /^Жим лёжа/ })))
  })

  it('focuses the search rather than restoring a removed favorite row', async () => {
    setup('/exercises')
    const favorite = await screen.findByRole('button', { name: `Избранное: ${first.name}` })
    fireEvent.click(favorite)
    await waitFor(() => expect(favorite.getAttribute('aria-pressed')).toBe('true'))
    fireEvent.click(screen.getByRole('button', { name: /^Избранное$/ }))
    fireEvent.click(await screen.findByRole('link', { name: /^Жим лёжа/ }))
    await screen.findByRole('heading', { name: first.name, level: 1 })
    const detailFavorite = screen.getByRole('button', { name: `Избранное: ${first.name}` })
    fireEvent.click(detailFavorite)
    await waitFor(() => expect(detailFavorite.getAttribute('aria-pressed')).toBe('false'))
    const scroll = vi.mocked(window.scrollTo)
    scroll.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'К упражнениям' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('searchbox')))
    expect(scroll).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: /^Жим лёжа/ })).toBeNull()
  })

  it('associates an invalid history period with both date inputs', async () => {
    setup()
    await screen.findByRole('heading', { name: first.name, level: 1 })
    const start = screen.getByLabelText('С даты')
    const end = screen.getByLabelText('По дату')
    fireEvent.change(start, { target: { value: '2026-12-05' } })
    fireEvent.change(end, { target: { value: '2026-12-04' } })
    const error = await screen.findByText('Проверьте даты начала и окончания периода.')
    for (const field of [start, end]) {
      expect(field.getAttribute('aria-invalid')).toBe('true')
      expect(field.getAttribute('aria-describedby')).toBe(error.closest('[role="alert"]')?.id)
    }
  })

  it('allows a personal card with missing details and reports independent history errors', async () => {
    const listExerciseHistory = vi.fn<ExerciseApi['listExerciseHistory']>()
      .mockRejectedValueOnce(new ApiError(500, undefined))
      .mockResolvedValueOnce({ items: [] })
    setup(`/exercises/${personalId}`, { listExerciseHistory })
    await screen.findByRole('heading', { name: personal.name, level: 1 })
    expect(screen.getByText('Описание пока не добавлено.')).toBeTruthy()
    expect(screen.getByText('Иллюстрации и видео пока недоступны.')).toBeTruthy()
    await screen.findByText('Не удалось загрузить историю.')
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    await screen.findByText('За этот период записанных результатов нет.')
  })

  it('keeps the first history page when loading the next page fails and retries its cursor', async () => {
    const one = { workoutId, startedAt: workout.startedAt, exercises: [{ ...workout.exercises[0], sets: [{ type: 'strength' as const, repetitions: 5 }] }] }
    const two = { ...one, workoutId: relatedId, exercises: [{ ...workout.exercises[0], sets: [{ type: 'strength' as const, repetitions: 9 }] }] }
    const listExerciseHistory = vi.fn<ExerciseApi['listExerciseHistory']>()
      .mockResolvedValueOnce({ items: [one], nextCursor: 'cursor' })
      .mockRejectedValueOnce(new ApiError(500, undefined))
      .mockResolvedValueOnce({ items: [two] })
    setup(undefined, { listExerciseHistory })
    await screen.findByText('5 повт.')
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }))
    await screen.findByText('Не удалось загрузить историю.')
    expect(screen.getByText('5 повт.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    await screen.findByText('9 повт.')
    expect(screen.getByText('5 повт.')).toBeTruthy()
    expect(listExerciseHistory.mock.calls.map(([, params]) => params.cursor)).toEqual([undefined, 'cursor', 'cursor'])
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull()
  })

  it('handles forbidden/missing or malformed exercise IDs without requesting history', async () => {
    const { api } = setup('/exercises/invalid')
    expect(await screen.findByText('Упражнение недоступно')).toBeTruthy()
    expect(api.getExerciseDetails).not.toHaveBeenCalled()
    expect(api.listExerciseHistory).not.toHaveBeenCalled()
  })

  it('shows 404 without revealing stale exercise details or querying history', async () => {
    const { api } = setup('/exercises/00000000-0000-0000-0000-000000000099')
    expect(await screen.findByText('Упражнение недоступно')).toBeTruthy()
    expect(api.getExerciseDetails).toHaveBeenCalledTimes(1)
    expect(api.listExerciseHistory).not.toHaveBeenCalled()
  })

  it('retries loading details after a network error', async () => {
    const getExerciseDetails = vi.fn<ExerciseApi['getExerciseDetails']>()
      .mockRejectedValueOnce(new ApiError(0, undefined))
      .mockResolvedValueOnce(details)
    setup(undefined, { getExerciseDetails })
    await screen.findByText('Не удалось загрузить упражнение')
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    await screen.findByRole('heading', { name: first.name, level: 1 })
    expect(getExerciseDetails).toHaveBeenCalledTimes(2)
  })

  it('creates one workout with the selected exercise, without sets, and opens it', async () => {
    const createWorkout = vi.fn<WorkoutApi['createWorkout']>()
    let complete!: (value: Workout) => void
    createWorkout.mockImplementation(() => new Promise(resolve => { complete = resolve }))
    const { router } = setup(undefined, {}, { createWorkout })
    const add = await screen.findByRole('button', { name: 'Добавить в тренировку' })
    fireEvent.click(add)
    fireEvent.click(add)
    await waitFor(() => expect(createWorkout).toHaveBeenCalledTimes(1))
    expect(createWorkout).toHaveBeenCalledWith({ startedAt: expect.any(String), exercises: [{ exerciseId: id, sets: [] }] })
    await act(async () => { complete(workout) })
    await screen.findByRole('heading', { name: 'Тренировка' })
    expect(router.state.location.pathname).toBe(`/workouts/${workoutId}`)
    expect(router.state.location.state).toEqual({ from: `/exercises/${id}` })
  })

  it('does not retry an uncertain creation automatically and links to the attempted local day across midnight', async () => {
    vi.setSystemTime(new Date('2026-12-02T20:59:59Z'))
    let fail!: (error: ApiError) => void
    const createWorkout = vi.fn<WorkoutApi['createWorkout']>(() => new Promise((_, reject) => { fail = reject }))
    setup(undefined, {}, { createWorkout }, 'Europe/Moscow')
    fireEvent.click(await screen.findByRole('button', { name: 'Добавить в тренировку' }))
    await waitFor(() => expect(createWorkout).toHaveBeenCalledTimes(1))
    expect(createWorkout.mock.calls[0][0].startedAt).toBe('2026-12-02T20:59:59.000Z')
    vi.setSystemTime(new Date('2026-12-02T21:00:01Z'))
    await act(async () => { fail(new ApiError(0, undefined)) })
    const verify = await screen.findByRole('link', { name: 'Проверьте календарь (в новой вкладке)' })
    expect(verify.getAttribute('href')).toBe('/calendar?month=2026-12&day=2026-12-02')
    expect(createWorkout).toHaveBeenCalledTimes(1)
  })
})
