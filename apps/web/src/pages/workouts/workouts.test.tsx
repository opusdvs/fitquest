import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { exerciseHistoryQueryKey, type ExerciseApi } from '../../entities/exercise'
import { workoutDetailQueryKey, type WorkoutApi } from '../../entities/workout'
import { ApiError, type Workout } from '../../shared/api'
import { EditWorkoutPage, WorkoutDetailsPage, WorkoutHistoryPage } from '.'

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

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
  }
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function pages(path = '/workouts', overrides: Partial<WorkoutApi> = {}) {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  let items = [{ id: first, startedAt: workout.startedAt }, { id: second, startedAt: '2026-11-20T07:00:00Z' }]
  const api: WorkoutApi = {
    listWorkouts: vi.fn(async cursor => ({ items: cursor ? items.slice(1) : items.slice(0, 1),
      ...(!cursor && items.length > 1 ? { nextCursor: 'opaque-cursor' } : {}) })),
    getWorkout: vi.fn(async () => workout),
    createWorkout: vi.fn(async () => workout),
    replaceWorkout: vi.fn(async () => workout),
    deleteWorkout: vi.fn(async id => { items = items.filter(item => item.id !== id) }),
    ...overrides,
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const exerciseApi: ExerciseApi = {
    listCategories: vi.fn(async () => []),
    listExercises: vi.fn(async () => []),
    listExerciseHistory: vi.fn(async () => ({ items: [] })),
    createExercise: vi.fn(async body => ({ ...body, id: 'new', scope: 'personal' })),
  }
  const router = createMemoryRouter([
    { path: '/workouts', element: <WorkoutHistoryPage api={api} timeZone="Europe/Moscow" /> },
    { path: '/workouts/:workoutId', element: <WorkoutDetailsPage api={api} exerciseApi={exerciseApi} timeZone="Europe/Moscow" /> },
    { path: '/workouts/:workoutId/edit', element: <EditWorkoutPage api={api} exerciseApi={exerciseApi} timeZone="Europe/Moscow" /> },
  ], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
  return { api, client, router }
}

describe('workout history', () => {
  it('keeps API ordering and loaded pages on return from details', async () => {
    const { api } = pages()
    await screen.findByText('23:00')
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить ещё' }))
    await screen.findByText('10:00')
    expect(api.listWorkouts).toHaveBeenCalledWith('opaque-cursor', expect.any(AbortSignal))
    const rows = within(screen.getByRole('list', { name: 'Тренировки' })).getAllByRole('link')
    expect(rows.map(row => row.getAttribute('href'))).toEqual([`/workouts/${first}`, `/workouts/${second}`])
    fireEvent.click(rows[0])
    await screen.findByRole('heading', { name: 'Тренировка' })
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
    await screen.findByText('10:00')
    expect(screen.getByText('23:00')).toBeTruthy()
  })

  it('keeps existing entries if next page fails and retries the cursor', async () => {
    const listWorkouts = vi.fn<WorkoutApi['listWorkouts']>()
      .mockResolvedValueOnce({ items: [{ id: first, startedAt: workout.startedAt }], nextCursor: 'cursor' })
      .mockRejectedValueOnce(new ApiError(500, undefined))
      .mockResolvedValueOnce({ items: [{ id: second, startedAt: '2026-11-20T07:00:00Z' }] })
    pages('/workouts', { listWorkouts })
    fireEvent.click(await screen.findByRole('button', { name: 'Загрузить ещё' }))
    await screen.findByText('Не удалось загрузить другие тренировки')
    expect(screen.getByText('23:00')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    await screen.findByText('10:00')
    expect(listWorkouts).toHaveBeenLastCalledWith('cursor', expect.any(AbortSignal))
  })

  it('shows retry on first read failure and empty state after success', async () => {
    const listWorkouts = vi.fn<WorkoutApi['listWorkouts']>()
      .mockRejectedValueOnce(new ApiError(500, undefined))
      .mockResolvedValueOnce({ items: [] })
    pages('/workouts', { listWorkouts })
    await screen.findByText('Не удалось загрузить историю')
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    await screen.findByText('Пока нет тренировок')
    expect(screen.getAllByRole('button', { name: 'Записать тренировку' })).toHaveLength(1)
  })
})

async function openDeleteConfirmation() {
  fireEvent.click(await screen.findByRole('button', { name: 'Дополнительные действия' }))
  fireEvent.click(screen.getByRole('button', { name: 'Удалить тренировку' }))
}

describe('workout details and deletion', () => {
  it('shows snapshot values and distinguishes missing distance from zero', async () => {
    pages(`/workouts/${first}`)
    await screen.findByText('Жим', { exact: true })
    const metrics = screen.getByLabelText('Сводка тренировки')
    expect(Array.from(metrics.querySelectorAll('dt'), term => [term.textContent, term.nextElementSibling?.textContent])).toEqual([
      ['Упражнения', '2'], ['Подходы', '4'], ['Повторения', '18'], ['Объём', '180 кг'], ['Время кардио', '13 мин 30 с'],
    ])
    expect(screen.queryByText('Europe/Moscow')).toBeNull()
    expect(screen.getByText(/23:00/)).toBeTruthy()
    const strengthTable = within(screen.getByRole('table', { name: 'Подходы: Жим' }))
    const cardioTable = within(screen.getByRole('table', { name: 'Подходы: Велотренажёр' }))
    expect(strengthTable.getAllByRole('columnheader').map(el => el.textContent)).toEqual(['Подход', 'Вес', 'Повторения', 'Объём'])
    expect(cardioTable.getAllByRole('columnheader').map(el => el.textContent)).toEqual(['Подход', 'Время', 'Дистанция'])
    const values = (row: HTMLElement) => within(row).getAllByRole('cell').map(cell => cell.textContent)
    expect(strengthTable.getAllByRole('row').slice(1).map(values)).toEqual([['22,5 кг', '8', '180 кг'], ['0 кг', '10', '0 кг']])
    expect(cardioTable.getAllByRole('row').slice(1).map(values)).toEqual([['12 мин 30 с', '—'], ['1 мин', '0 км']])
  })

  it('dismisses the actions disclosure on Escape and outside interaction', async () => {
    const { api } = pages(`/workouts/${first}`)
    const trigger = await screen.findByRole('button', { name: 'Дополнительные действия' })
    const remove = () => screen.queryByRole('button', { name: 'Удалить тренировку' })
    expect(remove()).toBeNull()
    fireEvent.click(trigger)
    remove()?.focus()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(remove()).toBeNull()
    expect(document.activeElement).toBe(trigger)
    fireEvent.click(trigger)
    fireEvent.pointerDown(screen.getByRole('heading', { name: 'Тренировка' }))
    expect(remove()).toBeNull()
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
    const updated: Workout = {
      ...workout,
      exercises: workout.exercises.map((exercise, index) => index === 0
        ? { ...exercise, sets: [{ type: 'strength', repetitions: 12, weightGrams: 22500 }, exercise.sets[1]] } : exercise),
    }
    let finishOldRead!: (value: Workout) => void
    const stale = new Promise<Workout>(resolve => { finishOldRead = resolve })
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>()
      .mockResolvedValueOnce(workout)
      .mockResolvedValueOnce(workout)
      .mockReturnValueOnce(stale)
      .mockResolvedValue(updated)
    const { client } = pages(`/workouts/${first}`, { getWorkout, replaceWorkout: vi.fn().mockResolvedValue(updated) })
    fireEvent.click(await screen.findByRole('button', { name: 'Редактировать' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Подход №1: Жим' }))
    await screen.findByLabelText('Повторения')
    void client.invalidateQueries({ queryKey: workoutDetailQueryKey(first) })
    await waitFor(() => expect(getWorkout).toHaveBeenCalledTimes(3))
    fireEvent.change(screen.getByLabelText('Повторения'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await screen.findByRole('cell', { name: '12' })
    const signal = getWorkout.mock.calls[2][1]
    expect(signal?.aborted).toBe(true)
    finishOldRead(workout)
    await stale
    expect(client.getQueryData(workoutDetailQueryKey(first))).toEqual(updated)
    expect(screen.getByRole('row', { name: /1\s+22,5 кг\s+12\s+270 кг/ })).toBeTruthy()
  })

  it('waits for a fresh detail read before initializing an edit from cache', async () => {
    const newer: Workout = {
      ...workout, exercises: workout.exercises.map((exercise, index) => index === 0
        ? { ...exercise, sets: [{ type: 'strength', repetitions: 12, weightGrams: 22500 }, exercise.sets[1]] } : exercise),
    }
    let resolveFresh!: (value: Workout) => void
    const fresh = new Promise<Workout>(resolve => { resolveFresh = resolve })
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>()
      .mockResolvedValueOnce(workout).mockReturnValueOnce(fresh)
    pages(`/workouts/${first}`, { getWorkout })
    fireEvent.click(await screen.findByRole('button', { name: 'Редактировать' }))
    await screen.findByText('Загружаем тренировку…')
    expect(screen.queryByRole('button', { name: 'Подход №1: Жим' })).toBeNull()
    resolveFresh(newer)
    fireEvent.click(await screen.findByRole('button', { name: 'Подход №1: Жим' }))
    expect(await screen.findByLabelText('Повторения')).toHaveProperty('value', '12')
  })

  it.each([true, false])('preserves focus across a fresh edit read without stealing outside focus (%s)', async focusLoadingHeading => {
    let resolveFresh!: (value: Workout) => void
    const fresh = new Promise<Workout>(resolve => { resolveFresh = resolve })
    const outside = document.createElement('button')
    outside.textContent = 'Другое действие'
    document.body.append(outside)
    try {
      pages(`/workouts/${first}/edit`, { getWorkout: vi.fn().mockReturnValue(fresh) })
      const loadingHeading = await screen.findByRole('heading', { name: 'Редактирование тренировки' })
      const target = focusLoadingHeading ? loadingHeading : outside
      target.focus()
      expect(document.activeElement).toBe(target)
      resolveFresh(workout)
      const editorHeading = await screen.findByRole('heading', { name: 'Редактировать тренировку' })
      expect(document.activeElement).toBe(focusLoadingHeading ? editorHeading : outside)
    } finally {
      outside.remove()
    }
  })

  it('keeps edited draft and announces unavailable record after a background 404', async () => {
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>()
      .mockResolvedValueOnce(workout)
      .mockRejectedValueOnce(new ApiError(404, undefined))
    const { client } = pages(`/workouts/${first}/edit`, { getWorkout })
    fireEvent.click(await screen.findByRole('button', { name: 'Подход №1: Жим' }))
    const reps = await screen.findByLabelText('Повторения')
    fireEvent.change(reps, { target: { value: '17' } })
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
    await client.invalidateQueries({ queryKey: workoutDetailQueryKey(first) })
    await screen.findByText(/Тренировка больше недоступна/)
    fireEvent.click(screen.getByRole('button', { name: 'Подход №1: Жим' }))
    expect(screen.getByLabelText('Повторения')).toHaveProperty('value', '17')
  })

  it('clears a cached detail if a fresh read discovers removal', async () => {
    const getWorkout = vi.fn<WorkoutApi['getWorkout']>()
      .mockResolvedValueOnce(workout)
      .mockRejectedValueOnce(new ApiError(404, undefined))
    const { client } = pages(`/workouts/${first}`, { getWorkout })
    await screen.findByText('Жим')
    await client.invalidateQueries({ queryKey: workoutDetailQueryKey(first) })
    await screen.findByText('Тренировка недоступна')
    await waitFor(() => expect(client.getQueryData(workoutDetailQueryKey(first))).toBeUndefined())
    expect(screen.queryByText('Жим')).toBeNull()
  })

  it('confirms deletion, removes cached detail, and resets history', async () => {
    const { api, client } = pages(`/workouts/${first}`)
    const previousKey = [...exerciseHistoryQueryKey, workout.exercises[0].exerciseId, 'previous']
    client.setQueryData(previousKey, { items: [workout] })
    await openDeleteConfirmation()
    let dialog = screen.getByRole('dialog')
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Отмена' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }))
    expect(api.deleteWorkout).not.toHaveBeenCalled()
    expect(client.getQueryData(previousKey)).toBeDefined()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Дополнительные действия' }))
    await openDeleteConfirmation()
    dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }))
    await screen.findByText('Тренировка удалена')
    expect(api.deleteWorkout).toHaveBeenCalledTimes(1)
    expect(client.getQueryData(previousKey)).toBeUndefined()
    expect(client.getQueryData(['workouts', 'detail', first])).toBeUndefined()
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
