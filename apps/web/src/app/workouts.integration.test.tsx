import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, Navigate, parsePath, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { exerciseHistoryQueryKey, type ExerciseApi } from '../entities/exercise'
import { calendarQueryKey, workoutDetailQueryKey, type CalendarApi, type WorkoutApi } from '../entities/workout'
import { ApiError, type Workout } from '../shared/api'
import { CalendarPage } from '../pages/calendar'
import { WorkoutEditRedirect, WorkoutDetailsPage } from '../pages/workouts'

const first = '00000000-0000-0000-0000-000000000001'
const second = '00000000-0000-0000-0000-000000000002'
const workout: Workout = {
  id: first,
  startedAt: '2026-12-02T20:00:00Z',
  exercises: [
    { id: 'a', exerciseId: 'a', name: 'Жим', type: 'strength',
      sets: [{ type: 'strength', repetitions: 8, weightGrams: 22500 }, { type: 'strength', repetitions: 10, weightGrams: 0 }] },
    { id: 'b', exerciseId: 'b', name: 'Велотренажёр', type: 'cardio',
      sets: [{ type: 'cardio', durationSeconds: 750 }, { type: 'cardio', durationSeconds: 60, distanceMeters: 0 }] },
  ],
}

function withRepetitions(repetitions: number): Workout {
  const [press, cardio] = workout.exercises
  return { ...workout, exercises: [
    { ...press, sets: [{ type: 'strength', repetitions, weightGrams: 22500 }, press.sets[1]] }, cardio,
  ] }
}

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
  }
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const calendarPath = '/calendar?month=2026-12&day=2026-12-02'

function pages(path = calendarPath, overrides: Partial<WorkoutApi> = {}, cachedWorkout?: Workout, state?: unknown,
  getCalendarMonth?: CalendarApi['getCalendarMonth']) {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  let items = [{ id: first, startedAt: workout.startedAt }, { id: second, startedAt: '2026-12-02T07:00:00Z' }]
  const api: WorkoutApi = {
    listWorkouts: vi.fn(async () => ({ items })),
    getWorkout: vi.fn(async () => workout),
    createWorkout: vi.fn(async () => workout),
    replaceWorkout: vi.fn(async () => workout),
    deleteWorkout: vi.fn(async id => { items = items.filter(item => item.id !== id) }),
    ...overrides,
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (cachedWorkout) client.setQueryData(workoutDetailQueryKey(cachedWorkout.id), cachedWorkout)
  const exerciseApi: ExerciseApi = {
    listCategories: vi.fn(async () => []),
    listExercises: vi.fn(async () => []),
    getExerciseDetails: vi.fn(async () => { throw new Error('Unexpected exercise details request') }),
    listExerciseHistory: vi.fn(async () => ({ items: [] })),
    createExercise: vi.fn(async body => ({ ...body, id: 'new', scope: 'personal', alternatives: body.alternatives ?? [], equipment: body.equipment ?? [], favorite: false })),
    setFavorite: vi.fn(async () => undefined),
  }
  const calendarApi: CalendarApi = {
    getCalendarMonth: getCalendarMonth ?? vi.fn(async month => ({
      month, timeZone: 'Europe/Moscow', days: month === '2026-12' && items.length
        ? [{ date: '2026-12-02', workouts: items }] : [],
    })),
  }
  const router = createMemoryRouter([
    { path: '/workouts', element: <Navigate to="/calendar" replace /> },
    { path: '/workouts/new', element: <Navigate to="/calendar" replace /> },
    { path: '/calendar', element: <CalendarPage api={calendarApi} workoutApi={api} timeZone="Europe/Moscow" /> },
    { path: '/profile', element: <h1>Профиль</h1> },
    { path: '/workouts/:workoutId', element: <WorkoutDetailsPage api={api} exerciseApi={exerciseApi} timeZone="Europe/Moscow" /> },
    { path: '/workouts/:workoutId/edit', element: <WorkoutEditRedirect /> },
  ], { initialEntries: ['/calendar?month=2026-10&day=2026-10-25', { ...parsePath(path), state }] })
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
  return { api, client, router }
}

describe('direct creation from calendar', () => {
  it.each(['/workouts', '/workouts/new'])('redirects legacy route %s to calendar without POST', async path => {
    const { api, router } = pages(path)
    await screen.findByRole('heading', { name: 'Календарь' })
    expect(router.state.location.pathname).toBe('/calendar')
    expect(api.createWorkout).not.toHaveBeenCalled()
  })

  it('creates an empty workout only once and opens its detail after success', async () => {
    const startedAt = '2026-12-02T17:30:00Z'
    vi.setSystemTime(new Date(startedAt))
    let finish!: (workout: Workout) => void
    const created = { id: first, startedAt, exercises: [] }
    const createWorkout = vi.fn<WorkoutApi['createWorkout']>(() => new Promise(resolve => { finish = resolve }))
    const { router } = pages(calendarPath, { createWorkout, getWorkout: vi.fn(async () => created) })
    const button = screen.getByRole('button', { name: 'Создать тренировку' })
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(createWorkout).toHaveBeenCalledExactlyOnceWith({ startedAt, exercises: [] }))
    expect(router.state.location.pathname).toBe('/calendar')
    await screen.findByText('Создаём тренировку…', { selector: '[role="status"]' })
    await act(async () => { finish(created) })
    await screen.findByText('Пока нет упражнений')
    expect(router.state.location.pathname).toBe(`/workouts/${first}`)
    expect(router.state.location.state).toEqual({ from: calendarPath })
  })

  it.each([
    {},
    { id: 'bad', startedAt: '2026-12-02T21:30:00Z', exercises: [] },
    { id: first, startedAt: 'invalid', exercises: [] },
    { id: first, startedAt: workout.startedAt },
    { id: first, startedAt: workout.startedAt, exercises: workout.exercises },
  ])('treats an invalid success response as an unknown result (%j)', async invalidResponse => {
    const createWorkout = vi.fn<WorkoutApi['createWorkout']>().mockResolvedValue(invalidResponse as Workout)
    const { router, api, client } = pages(calendarPath, { createWorkout })
    fireEvent.click(screen.getByRole('button', { name: 'Создать тренировку' }))
    await screen.findByText(/Не удалось подтвердить создание тренировки/)
    expect(screen.getByRole('button', { name: 'Повторить создание' })).toBeTruthy()
    expect(createWorkout).toHaveBeenCalledTimes(1)
    expect(router.state.location.pathname).toBe('/calendar')
    expect(api.getWorkout).not.toHaveBeenCalled()
    expect(client.getQueryData(workoutDetailQueryKey(first))).toBeUndefined()
  })

  it('preserves keyboard focus when a lost response creates the first list entry', async () => {
    const createWorkout = vi.fn<WorkoutApi['createWorkout']>().mockRejectedValue(new Error('network'))
    const getCalendarMonth = vi.fn<CalendarApi['getCalendarMonth']>()
      .mockResolvedValueOnce({ month: '2026-12', timeZone: 'Europe/Moscow', days: [] })
      .mockResolvedValue({ month: '2026-12', timeZone: 'Europe/Moscow',
        days: [{ date: '2026-12-02', workouts: [{ id: first, startedAt: workout.startedAt }] }] })
    pages(calendarPath, { createWorkout }, undefined, undefined, getCalendarMonth)
    await screen.findByText('В этот день нет тренировок')
    const button = screen.getByRole('button', { name: 'Создать тренировку' })
    act(() => { button.focus() })
    fireEvent.click(button)
    const retry = await screen.findByRole('button', { name: 'Повторить создание' })
    await screen.findByRole('list', { name: 'Тренировки дня' })
    expect(document.activeElement).toBe(retry)
  })

  it('does not create in parallel or navigate after leaving and reopening calendar', async () => {
    let finish!: (value: Workout) => void
    const createWorkout = vi.fn<WorkoutApi['createWorkout']>(() => new Promise(resolve => { finish = resolve }))
    const { router } = pages(calendarPath, { createWorkout })
    fireEvent.click(screen.getByRole('button', { name: 'Создать тренировку' }))
    await waitFor(() => expect(createWorkout).toHaveBeenCalledTimes(1))
    await act(async () => { await router.navigate('/profile') })
    await act(async () => { await router.navigate(calendarPath) })
    const loading = await screen.findByText('Создаём тренировку…', { selector: '[role="status"]' })
    expect(loading).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Создать тренировку/ }))
    await act(async () => { finish({ ...workout, exercises: [] }) })
    expect(createWorkout).toHaveBeenCalledTimes(1)
    expect(router.state.location.pathname).toBe('/calendar')
  })

  it.each([new ApiError(422, { code: 'validation_failed', message: 'Ошибка', requestId: 'test-request' }), new Error('network')])('offers manual retry with original time after failure %s', async error => {
    const startedAt = '2026-12-02T17:30:00Z'
    vi.setSystemTime(new Date(startedAt))
    const created = { id: first, startedAt, exercises: [] }
    const createWorkout = vi.fn<WorkoutApi['createWorkout']>()
      .mockRejectedValueOnce(error).mockResolvedValueOnce(created)
    const { router } = pages(calendarPath, { createWorkout })
    fireEvent.click(screen.getByRole('button', { name: 'Создать тренировку' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(error instanceof ApiError ? 'Не удалось создать тренировку' : 'Не удалось подтвердить создание тренировки')
    expect(router.state.location.pathname).toBe('/calendar')
    expect(createWorkout).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date('2026-12-02T18:30:00Z'))
    fireEvent.click(screen.getByRole('button', { name: 'Повторить создание' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/workouts/${first}`))
    expect(createWorkout.mock.calls).toEqual([[{ startedAt, exercises: [] }], [{ startedAt, exercises: [] }]])
  })
})

describe('return from workout details', () => {
  it('returns to the selected calendar day and restores its list', async () => {
    const { router } = pages()
    const list = await screen.findByRole('list', { name: 'Тренировки дня' })
    const rows = within(list).getAllByRole('link')
    expect(rows.map(row => row.getAttribute('href'))).toEqual([`/workouts/${first}`, `/workouts/${second}`])
    fireEvent.click(rows[0])
    await screen.findByText('Жим', { exact: true })
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
    await screen.findByRole('list', { name: 'Тренировки дня' })
    expect(router.state.location.pathname + router.state.location.search).toBe(calendarPath)
    expect(screen.getByText('23:00')).toBeTruthy()
    expect(screen.getByText('10:00')).toBeTruthy()
  })

  it('returns to calendar from a directly opened workout', async () => {
    const { router } = pages(`/workouts/${first}`)
    await screen.findByText('Жим', { exact: true })
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
    expect(router.state.location.pathname).toBe('/calendar')
  })
})

async function openDeleteConfirmation() {
  const remove = await screen.findByRole('button', { name: 'Действия тренировки' })
  remove.focus()
  fireEvent.click(remove)
  fireEvent.click(screen.getByRole('button', { name: 'Удалить тренировку' }))
  return remove
}

describe('workout details and deletion', () => {
  it('shows snapshot values and distinguishes missing distance from zero', async () => {
    pages(`/workouts/${first}`)
    await screen.findByText('Жим', { exact: true })
    expect(screen.queryByLabelText('Сводка тренировки')).toBeNull()
    expect(screen.queryByText('Europe/Moscow')).toBeNull()
    expect(screen.getByText(/23:00/)).toBeTruthy()
    const sets = screen.getAllByRole('button', { name: /^Подход №/ })
    expect(sets).toHaveLength(4)
    for (const [index, values] of [['22,5 кг', '8 повт.'], ['0 кг', '10 повт.'], ['12:30', '—'], ['1:00', '0 км']].entries()) {
      for (const value of values) expect(within(sets[index]).getByText(value)).toBeTruthy()
    }
  })

  it('retains the draft after a failed last-exercise removal after retry', async () => {
    const single = { ...workout, exercises: workout.exercises.slice(0, 1) }
    const empty = { ...workout, exercises: [] }
    let rejectRemoval!: (error: Error) => void
    const replaceWorkout = vi.fn<WorkoutApi['replaceWorkout']>()
      .mockReturnValueOnce(new Promise<Workout>((_, reject) => { rejectRemoval = reject }))
      .mockResolvedValueOnce(empty)
    const { api, client, router } = pages(`/workouts/${first}`, {
      getWorkout: vi.fn().mockResolvedValue(single), replaceWorkout,
    })
    const card = within(await screen.findByRole('region', { name: 'Жим' }))
    fireEvent.click(card.getByRole('button', { name: 'Действия упражнения' }))
    fireEvent.click(card.getByRole('button', { name: 'Удалить упражнение' }))
    expect(screen.getByText('Пока нет упражнений')).toBeTruthy()
    expect(screen.getByText('Сохраняем изменения…')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Действия тренировки' }).matches(':disabled')).toBe(true)
    rejectRemoval(new ApiError(500, undefined))
    const retry = await screen.findByRole('button', { name: 'Повторить сохранение' })
    expect(screen.getByText('Пока нет упражнений')).toBeTruthy()
    expect(client.getQueryData(workoutDetailQueryKey(first))).toEqual(single)
    fireEvent.click(retry)
    await waitFor(() => expect(client.getQueryData(workoutDetailQueryKey(first))).toEqual(empty))
    expect(replaceWorkout.mock.calls).toEqual([
      [first, { startedAt: workout.startedAt, exercises: [] }],
      [first, { startedAt: workout.startedAt, exercises: [] }],
    ])
    expect(screen.queryByRole('region', { name: 'Жим' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Добавить упражнение' })).toBeTruthy()
    expect(router.state.location.pathname).toBe(`/workouts/${first}`)
    expect(api.deleteWorkout).not.toHaveBeenCalled()
  })

  it('dismisses the actions disclosure on Escape and outside interaction', async () => {
    const { api } = pages(`/workouts/${first}`)
    const card = within(await screen.findByRole('region', { name: 'Велотренажёр' }))
    const trigger = card.getByRole('button', { name: 'Действия упражнения' })
    const menu = () => card.queryByRole('group', { name: 'Действия упражнения' })
    expect(menu()).toBeNull()
    const removeWorkout = screen.getByRole('button', { name: 'Действия тренировки' })
    expect(card.queryByRole('button', { name: 'Удалить тренировку' })).toBeNull()
    fireEvent.click(trigger)
    const actions = within(card.getByRole('group', { name: 'Действия упражнения' }))
    expect(actions.getAllByRole('button').map(button => button.textContent)).toEqual([
      'Заменить упражнение', 'Удалить упражнение', 'Прошлое выполнение',
    ])
    expect(actions.getByRole('button', { name: 'Прошлое выполнение' }).getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Отмена' })).toBeNull()
    actions.getByRole('button', { name: 'Заменить упражнение' }).focus()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(trigger)
    fireEvent.click(trigger)
    fireEvent.pointerDown(removeWorkout)
    expect(menu()).toBeNull()
    expect(api.deleteWorkout).not.toHaveBeenCalled()
  })

  it('does not fetch invalid UUIDs and displays unavailable state', async () => {
    const { api } = pages('/workouts/invalid')
    await screen.findByText('Тренировка недоступна')
    expect(api.getWorkout).not.toHaveBeenCalled()
  })

  it('displays the same unavailable state on a 404', async () => {
    pages(`/workouts/${first}`, { getWorkout: vi.fn().mockRejectedValue(new ApiError(404, undefined)) })
    await screen.findByText('Тренировка недоступна')
    expect(screen.queryByText('Жим')).toBeNull()
  })

  it('does not let an older in-flight detail read overwrite a saved edit', async () => {
    const updated = withRepetitions(12)
    let finishOldRead!: (value: Workout) => void
    const stale = new Promise<Workout>(resolve => { finishOldRead = resolve })
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>()
      .mockResolvedValueOnce(workout)
      .mockReturnValueOnce(stale)
      .mockResolvedValue(updated)
    const { client } = pages(`/workouts/${first}`, { getWorkout, replaceWorkout: vi.fn().mockResolvedValue(updated) })
    fireEvent.click(await screen.findByRole('button', { name: /^Подход №1: Жим/ }))
    await screen.findByLabelText('Повторения')
    void client.invalidateQueries({ queryKey: workoutDetailQueryKey(first) })
    await waitFor(() => expect(getWorkout).toHaveBeenCalledTimes(2))
    fireEvent.change(screen.getByLabelText('Повторения'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
    await waitFor(() => expect(client.getQueryData(workoutDetailQueryKey(first))).toEqual(updated))
    const signal = getWorkout.mock.calls[1][1]
    expect(signal?.aborted).toBe(true)
    finishOldRead(workout)
    await stale
    expect(client.getQueryData(workoutDetailQueryKey(first))).toEqual(updated)
  })

  it('keeps a failed autosave available for retry and never writes a cancelled set dialog', async () => {
    const saved = withRepetitions(12)
    const replaceWorkout = vi.fn<WorkoutApi['replaceWorkout']>()
      .mockRejectedValueOnce(new ApiError(500, undefined))
      .mockResolvedValueOnce(saved)
    const { client, router } = pages(`/workouts/${first}`, { replaceWorkout })
    fireEvent.click(await screen.findByRole('button', { name: /^Подход №1: Жим/ }))
    fireEvent.change(await screen.findByLabelText('Повторения'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
    const retry = await screen.findByRole('button', { name: /Повторить/ })
    expect(replaceWorkout).toHaveBeenCalledTimes(1)
    expect(screen.getByText('12 повт.')).toBeTruthy()
    fireEvent.click(retry)
    await waitFor(() => expect(client.getQueryData(workoutDetailQueryKey(first))).toEqual(saved))
    expect(replaceWorkout.mock.calls[0]).toEqual(replaceWorkout.mock.calls[1])

    fireEvent.click(await screen.findByRole('button', { name: /^Подход №1: Жим/ }))
    fireEvent.change(await screen.findByLabelText('Повторения'), { target: { value: '15' } })
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }))
    expect(screen.getByText('12 повт.')).toBeTruthy()
    expect(router.state.location.pathname).toBe(`/workouts/${first}`)
    expect(replaceWorkout).toHaveBeenCalledTimes(2)
  })

  it('saves the chosen date and time together when focus leaves both fields', async () => {
    const saved = { ...workout, startedAt: '2026-12-03T18:30:00Z' }
    const replaceWorkout = vi.fn<WorkoutApi['replaceWorkout']>().mockResolvedValue(saved)
    const { client } = pages(`/workouts/${first}`, { replaceWorkout })
    fireEvent.click(await screen.findByRole('button', { name: /Начало тренировки/ }))
    const date = screen.getByLabelText('Дата')
    const time = screen.getByLabelText('Время')
    fireEvent.change(date, { target: { value: '2026-12-03' } })
    fireEvent.blur(date, { relatedTarget: time })
    fireEvent.change(time, { target: { value: '21:30' } })
    expect(replaceWorkout).not.toHaveBeenCalled()
    fireEvent.blur(time, { relatedTarget: screen.getByRole('button', { name: 'Назад' }) })
    await waitFor(() => expect(client.getQueryData(workoutDetailQueryKey(first))).toEqual(saved))
    expect(replaceWorkout).toHaveBeenCalledTimes(1)
    expect(Date.parse(replaceWorkout.mock.calls[0][1].startedAt)).toBe(Date.parse(saved.startedAt))
    expect(screen.getByRole('button', { name: /Начало тренировки/ }).textContent).toContain('21:30')
  })

  it('waits for a fresh detail read before initializing an edit from cache', async () => {
    const newer = withRepetitions(12)
    let resolveFresh!: (value: Workout) => void
    const fresh = new Promise<Workout>(resolve => { resolveFresh = resolve })
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>()
      .mockReturnValueOnce(fresh)
    pages(`/workouts/${first}`, { getWorkout }, workout)
    await screen.findByText('Загружаем тренировку…')
    expect(screen.queryByRole('button', { name: /^Подход №1: Жим/ })).toBeNull()
    resolveFresh(newer)
    fireEvent.click(await screen.findByRole('button', { name: /^Подход №1: Жим/ }))
    expect(await screen.findByLabelText('Повторения')).toHaveProperty('value', '12')
  })

  it.each([true, false])('preserves focus across a fresh edit read without stealing outside focus (%s)', async focusLoadingHeading => {
    let resolveFresh!: (value: Workout) => void
    const fresh = new Promise<Workout>(resolve => { resolveFresh = resolve })
    const outside = document.createElement('button')
    outside.textContent = 'Другое действие'
    document.body.append(outside)
    try {
      pages(`/workouts/${first}`, { getWorkout: vi.fn().mockReturnValue(fresh) })
      const loadingHeading = await screen.findByRole('heading', { name: 'Тренировка' })
      const target = focusLoadingHeading ? loadingHeading : outside
      target.focus()
      expect(document.activeElement).toBe(target)
      resolveFresh(workout)
      await screen.findByRole('button', { name: /^Подход №1: Жим/ })
      const editorHeading = screen.getByRole('heading', { name: 'Тренировка' })
      expect(document.activeElement).toBe(focusLoadingHeading ? editorHeading : outside)
    } finally {
      outside.remove()
    }
  })

  it('updates a clean page after a background read', async () => {
    const changed = { ...workout, exercises: workout.exercises.slice(1) }
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>().mockResolvedValueOnce(workout).mockResolvedValueOnce(changed)
    const { client } = pages(`/workouts/${first}`, { getWorkout })
    await screen.findByRole('region', { name: 'Жим' })
    await client.invalidateQueries({ queryKey: workoutDetailQueryKey(first) })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Жим' })).toBeNull())
    expect(screen.getByRole('region', { name: 'Велотренажёр' })).toBeTruthy()
  })

  it('removes the clean page when another session deletes its workout', async () => {
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>()
      .mockResolvedValueOnce(workout).mockRejectedValueOnce(new ApiError(404, undefined))
    const { client } = pages(`/workouts/${first}`, { getWorkout })
    await screen.findByRole('region', { name: 'Жим' })
    await client.invalidateQueries({ queryKey: workoutDetailQueryKey(first) })
    await screen.findByText('Тренировка недоступна')
    expect(screen.queryByRole('region', { name: 'Жим' })).toBeNull()
    expect(client.getQueryData(workoutDetailQueryKey(first))).toBeUndefined()
  })

  it('preserves unsubmitted set input when a background read completes', async () => {
    const changed = { ...workout, exercises: workout.exercises.slice(1) }
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>().mockResolvedValueOnce(workout).mockResolvedValueOnce(changed)
    const saved = withRepetitions(17)
    const replaceWorkout = vi.fn<WorkoutApi['replaceWorkout']>().mockResolvedValue(saved)
    const { client } = pages(`/workouts/${first}`, { getWorkout, replaceWorkout })
    fireEvent.click(await screen.findByRole('button', { name: /^Подход №1: Жим/ }))
    fireEvent.change(await screen.findByLabelText('Повторения'), { target: { value: '17' } })
    await act(async () => {
      await client.invalidateQueries({ queryKey: workoutDetailQueryKey(first) })
    })
    expect(client.getQueryData(workoutDetailQueryKey(first))).toEqual(changed)
    const dialog = within(screen.getByRole('dialog', { name: 'Подход №1' }))
    expect(dialog.getByLabelText('Повторения')).toHaveProperty('value', '17')
    fireEvent.click(dialog.getByRole('button', { name: 'Применить' }))
    await waitFor(() => expect(client.getQueryData(workoutDetailQueryKey(first))).toEqual(saved))
    expect(screen.getByText('17 повт.')).toBeTruthy()
  })

  it('keeps edited draft and announces unavailable record after a background 404', async () => {
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>()
      .mockResolvedValueOnce(workout)
      .mockRejectedValueOnce(new ApiError(404, undefined))
    const replaceWorkout = vi.fn<WorkoutApi['replaceWorkout']>().mockRejectedValue(new ApiError(404, undefined))
    const { client } = pages(`/workouts/${first}`, { getWorkout, replaceWorkout })
    fireEvent.click(await screen.findByRole('button', { name: /^Подход №1: Жим/ }))
    const reps = await screen.findByLabelText('Повторения')
    fireEvent.change(reps, { target: { value: '17' } })
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
    await screen.findByRole('button', { name: /Повторить/ })
    await client.invalidateQueries({ queryKey: workoutDetailQueryKey(first) })
    await screen.findByText(/Тренировка больше недоступна/)
    fireEvent.click(screen.getByRole('button', { name: /^Подход №1: Жим/ }))
    expect(screen.getByLabelText('Повторения')).toHaveProperty('value', '17')
  })

  it('redirects an old edit link to the same workout', async () => {
    const { router } = pages(`/workouts/${first}/edit`)
    await screen.findByRole('button', { name: /^Подход №1: Жим/ })
    expect(router.state.location.pathname).toBe(`/workouts/${first}`)
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('never exposes a cached workout when a fresh opening read returns 404', async () => {
    pages(`/workouts/${first}`, { getWorkout: vi.fn().mockRejectedValue(new ApiError(404, undefined)) }, workout)
    await screen.findByText('Тренировка недоступна')
    expect(screen.queryByRole('button', { name: /^Подход №1: Жим/ })).toBeNull()
  })

  it('confirms deletion, removes cached detail and refreshes the selected day and exercise history', async () => {
    const { api, client, router } = pages(`/workouts/${first}`, {}, undefined, { from: calendarPath })
    const previousKey = [...exerciseHistoryQueryKey, workout.exercises[0].exerciseId, 'previous']
    const monthKey = [...calendarQueryKey, '2026-11', 'Europe/Moscow']
    client.setQueryData(monthKey, { month: '2026-11', timeZone: 'Europe/Moscow', days: [] })
    client.setQueryData(previousKey, { items: [workout] })
    const removeWorkout = await openDeleteConfirmation()
    let dialog = screen.getByRole('dialog')
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Отмена' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }))
    expect(api.deleteWorkout).not.toHaveBeenCalled()
    expect(client.getQueryData(previousKey)).toBeDefined()
    expect(screen.getByText('8 повт.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(removeWorkout))
    await openDeleteConfirmation()
    dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }))
    await screen.findByText('Тренировка удалена')
    expect(router.state.location.pathname + router.state.location.search).toBe(calendarPath)
    expect(api.deleteWorkout).toHaveBeenCalledTimes(1)
    expect(client.getQueryData(previousKey)).toBeUndefined()
    expect(client.getQueryData(workoutDetailQueryKey(first))).toBeUndefined()
    expect(client.getQueryState(monthKey)?.isInvalidated).toBe(true)
    await screen.findByText('10:00')
    expect(screen.queryByText('23:00')).toBeNull()
  })

  it.each([0, 500, 502])('requires fresh GET after unknown DELETE response (%i) before permitting another delete', async status => {
    const error = status === 0 ? new ApiError(0, undefined) :
      new ApiError(status, { code: 'internal_error', message: 'Ошибка сервера', requestId: 'synthetic' })
    const deleteWorkout = vi.fn<WorkoutApi['deleteWorkout']>().mockRejectedValueOnce(error)
    const { api } = pages(`/workouts/${first}`, { deleteWorkout })
    await openDeleteConfirmation()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    await screen.findByText('Сервер не подтвердил удаление.')
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Удалить' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Проверить тренировку' }))
    await screen.findByText('Тренировка ещё доступна')
    expect(api.getWorkout).toHaveBeenCalledTimes(2)
    expect(deleteWorkout).toHaveBeenCalledTimes(1)
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' })).toBeTruthy()
  })

  it('recovers from failed delete verification then shows unavailable on 404', async () => {
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>()
      .mockResolvedValueOnce(workout)
      .mockRejectedValueOnce(new ApiError(500, undefined))
      .mockRejectedValueOnce(new ApiError(404, undefined))
    const deleteWorkout = vi.fn<WorkoutApi['deleteWorkout']>().mockRejectedValueOnce(new ApiError(0, undefined))
    pages(`/workouts/${first}`, { getWorkout, deleteWorkout })
    await openDeleteConfirmation()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Проверить тренировку' }))
    await screen.findByText('Не удалось проверить тренировку. Повторите проверку.')
    fireEvent.click(screen.getByRole('button', { name: 'Проверить тренировку' }))
    await screen.findByText('Тренировка недоступна')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(deleteWorkout).toHaveBeenCalledTimes(1)
  })
})
