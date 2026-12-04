import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ExerciseApi } from '../../entities/exercise'
import type { WorkoutApi } from '../../entities/workout'
import { ApiError, type Exercise, type Workout } from '../../shared/api'
import { WorkoutEditor } from '.'

const exercise: Exercise = { id: 's', name: 'Жим гантелей', categoryId: 'cat', scope: 'preset', type: 'strength' }
const cardio: Exercise = { ...exercise, id: 'c', name: 'Бег', type: 'cardio' }
const workout: Workout = { id: 'w', startedAt: '2026-10-25T00:30:22.123456Z', exercises: [{ id: 'old', exerciseId: exercise.id, name: exercise.name, type: 'strength', sets: [{ type: 'strength', repetitions: 8, weightGrams: 10000 }] }] }

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
  }
})
afterEach(cleanup)

function setup(existing?: Workout, overrides: Partial<WorkoutApi> = {}, exerciseOverrides: Partial<ExerciseApi> = {}) {
  const api: WorkoutApi = {
    listWorkouts: vi.fn(async () => ({ items: [] })),
    getWorkout: vi.fn(async () => workout),
    createWorkout: vi.fn(async () => workout),
    replaceWorkout: vi.fn(async () => workout),
    deleteWorkout: vi.fn(async () => undefined),
    ...overrides,
  }
  const exerciseApi: ExerciseApi = {
    listExerciseHistory: vi.fn(async () => ({ items: [] })),
    listCategories: vi.fn(async () => [{ id: 'cat', code: 'cat', name: 'Общие' }]),
    listExercises: vi.fn(async () => [exercise, cardio]),
    createExercise: vi.fn(async body => ({ ...body, id: 'personal', scope: 'personal' })),
    ...exerciseOverrides,
  }
  const saved = vi.fn()
  const router = createMemoryRouter([
    { path: '/workouts', element: <h1>История</h1> },
    { path: '/editor', element: <WorkoutEditor api={api} exerciseApi={exerciseApi} timeZone="Europe/Vilnius" workout={existing} onSaved={value => { saved(value); void router.navigate('/workouts') }} onCancel={() => void router.navigate('/workouts')} /> },
  ], { initialEntries: ['/workouts', '/editor'] })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
  return { api, exerciseApi, saved, router }
}
async function add(name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Добавить упражнение' }))
  const dialog = screen.getByRole('dialog')
  fireEvent.click(await within(dialog).findByRole('button', { name: new RegExp(name) }))
}
function field(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

describe('workout editor', () => {
  it('adds an empty set from a collapsed exercise and reopens invalid drafts', async () => {
    setup(workout)
    const toggle = screen.getByRole('button', { name: /Жим гантелей/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('group', { name: /Подход 1/ })).toBeNull()
    const opener = screen.getByRole('button', { name: 'Добавить подход' })
    fireEvent.click(opener)
    const dialog = within(screen.getByRole('dialog', { name: 'Подход №2' }))
    fireEvent.click(dialog.getByRole('button', { name: 'Добавить' }))
    await waitFor(() => expect(document.activeElement).toBe(opener))
    const repetitions = within(screen.getByRole('group', { name: /Подход 2/ })).getByLabelText('Повторения')
    fireEvent.change(repetitions, { target: { value: '10001' } })
    fireEvent.click(toggle)
    expect(toggle.textContent).toContain('2 подхода')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    const set = screen.getByRole('group', { name: /Подход 2/ })
    expect((within(set).getByLabelText('Повторения') as HTMLInputElement).value).toBe('10001')
    await waitFor(() => expect(document.activeElement).toBe(repetitions))
  })

  it('steps strength values within bounds and discards cancelled input', () => {
    setup(workout)
    const opener = screen.getByRole('button', { name: 'Добавить подход' })
    fireEvent.click(opener)
    const dialog = within(screen.getByRole('dialog'))
    const weight = dialog.getByLabelText('Вес') as HTMLInputElement
    const reps = dialog.getByLabelText('Повторения') as HTMLInputElement
    const increment = dialog.getByRole('button', { name: 'Увеличить вес' })
    const decrement = dialog.getByRole('button', { name: 'Уменьшить вес' })
    fireEvent.click(decrement)
    expect(weight.value).toBe('')
    fireEvent.click(increment)
    expect(weight.value).toBe('1')
    decrement.focus()
    fireEvent.click(decrement)
    expect(document.activeElement).toBe(weight)
    fireEvent.click(decrement)
    expect(weight.value).toBe('0')
    fireEvent.change(weight, { target: { value: '22,501' } })
    fireEvent.click(increment)
    expect(weight.value.replace(',', '.')).toBe('23.501')
    fireEvent.change(weight, { target: { value: '1999' } })
    increment.focus()
    fireEvent.click(increment)
    expect(document.activeElement).toBe(weight)
    fireEvent.click(increment)
    expect(weight.value).toBe('2000')
    fireEvent.click(dialog.getByRole('button', { name: 'Увеличить число повторений' }))
    expect(reps.value).toBe('1')
    fireEvent.click(dialog.getByRole('button', { name: 'Уменьшить число повторений' }))
    expect(reps.value).toBe('1')
    fireEvent.click(dialog.getByRole('button', { name: 'Отмена' }))
    fireEvent.click(opener)
    const reopened = within(screen.getByRole('dialog', { name: 'Подход №2' }))
    expect((reopened.getByLabelText('Вес') as HTMLInputElement).value).toBe('')
    expect((reopened.getByLabelText('Повторения') as HTMLInputElement).value).toBe('')
  })

  it('opens a saved exercise rejected by the API and keeps its error visible when collapsed', async () => {
    const message = 'Проверьте вес подхода.'
    const error = new ApiError(422, {
      code: 'validation_failed', message: 'Проверьте поля.', requestId: 'request',
      fieldErrors: [{ location: 'body', field: '/exercises/0/sets/0/weightGrams', message }],
    })
    setup(workout, { replaceWorkout: vi.fn().mockRejectedValue(error) })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    const toggle = screen.getByRole('button', { name: /Жим гантелей/ })
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Вес')))
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(toggle)
    expect(screen.getAllByText(message).some(node => !node.closest('[hidden]'))).toBe(true)
  })

  it('creates mixed workout, validates precision, preserves optional distance and navigates after save', async () => {
    const { api, saved } = setup()
    fireEvent.click(screen.getByRole('button', { name: /^Начало тренировки/ }))
    field('Дата', '2026-12-02')
    field('Время', '08:30')
    await add(exercise.name)
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подход', description: exercise.name }))
    field('Повторения', '8')
    field('Вес', '22,5001')
    const strengthDialog = within(screen.getByRole('dialog'))
    fireEvent.click(strengthDialog.getByRole('button', { name: 'Добавить' }))
    expect(strengthDialog.getByLabelText('Вес').getAttribute('aria-invalid')).toBe('true')
    field('Вес', '22,501')
    fireEvent.click(strengthDialog.getByRole('button', { name: 'Добавить' }))
    await add(cardio.name)
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подход', description: cardio.name }))
    field('Минуты', '10')
    field('Секунды', '20')
    field('Дистанция', '0')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Добавить' }))
    expect(api.createWorkout).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
    expect(api.createWorkout).toHaveBeenCalledWith({ startedAt: '2026-12-02T06:30:00Z', exercises: [
      { exerciseId: exercise.id, sets: [{ type: 'strength', repetitions: 8, weightGrams: 22501 }] },
      { exerciseId: cardio.id, sets: [{ type: 'cardio', durationSeconds: 620, distanceMeters: 0 }] },
    ] })
    expect(await screen.findByRole('heading', { name: 'История' })).toBeTruthy()
  })

  it('provides exercise context and keeps keyboard focus after removal', async () => {
    setup(workout)
    fireEvent.click(screen.getByRole('button', { name: /Жим гантелей/ }))
    const group = screen.getByRole('group', { name: 'Подход 1: Жим гантелей' })
    expect(within(group).getByLabelText('Вес')).toBeTruthy()
    const removeSet = within(group).getByRole('button', { name: 'Удалить подход 1' })
    expect(document.getElementById(removeSet.getAttribute('aria-describedby') ?? '')?.textContent).toBe(exercise.name)
    removeSet.focus()
    fireEvent.click(removeSet)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Добавить подход' })))
    const remove = screen.getByRole('button', { name: 'Удалить упражнение' })
    remove.focus()
    fireEvent.click(remove)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Добавить упражнение' })))
  })

  it('preserves exact instant and historical id on unchanged time', async () => {
    const { api, saved } = setup(workout)
    fireEvent.click(screen.getByRole('button', { name: /Жим гантелей/ }))
    field('Повторения', '12')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
    expect(api.replaceWorkout).toHaveBeenCalledWith(workout.id, { startedAt: workout.startedAt, exercises: [{ id: 'old', exerciseId: exercise.id, sets: [{ type: 'strength', repetitions: 12, weightGrams: 10000 }] }] })
  })

  it('allows explicit alternate offset after editing fold and rejects gap', async () => {
    const { api } = setup(workout)
    fireEvent.click(screen.getByRole('button', { name: /^Начало тренировки/ }))
    field('Дата', '2026-03-29')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(api.replaceWorkout).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Время').getAttribute('aria-invalid')).toBe('true')
    field('Дата', '2026-10-25')
    expect(screen.getByLabelText('Смещение UTC')).toBeTruthy()
    field('Смещение UTC', '+02:00')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(api.replaceWorkout).toHaveBeenCalledWith(workout.id, expect.objectContaining({ startedAt: '2026-10-25T01:30:00Z' })))
  })

  it('preserves draft on unknown result and confirms browser back', async () => {
    const { api, router } = setup(workout, { replaceWorkout: vi.fn(async () => { throw new ApiError(0, undefined) }) })
    fireEvent.click(screen.getByRole('button', { name: /Жим гантелей/ }))
    field('Повторения', '10')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByRole('link', { name: /Проверить тренировку/ })).toBeTruthy()
    expect(api.replaceWorkout).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText('Повторения') as HTMLInputElement).value).toBe('10')
    void router.navigate(-1)
    expect(await screen.findByRole('dialog')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Продолжить редактирование' }))
    expect((screen.getByLabelText('Повторения') as HTMLInputElement).value).toBe('10')
    void router.navigate(-1)
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'Выйти без сохранения' }))
    expect(await screen.findByRole('heading', { name: 'История' })).toBeTruthy()
  })
  it('treats gateway errors as unknown and focuses the check action notice', async () => {
    const { api } = setup(workout, { replaceWorkout: vi.fn(async () => { throw new ApiError(502, undefined) }) })
    fireEvent.click(screen.getByRole('button', { name: /Жим гантелей/ }))
    field('Повторения', '9')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    const check = await screen.findByRole('link', { name: /Проверить тренировку/ })
    expect(check.getAttribute('target')).toBe('_blank')
    expect(check.getAttribute('href')).toBe('/workouts/w')
    expect(api.replaceWorkout).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText('Повторения') as HTMLInputElement).value).toBe('9')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('alert')))
  })

  it('blocks navigation while saving and navigates normally after successful response', async () => {
    let resolveSave: (value: Workout) => void = () => undefined
    const response = new Promise<Workout>(resolve => { resolveSave = resolve })
    const { router, saved } = setup(workout, { replaceWorkout: vi.fn(() => response) })
    fireEvent.click(screen.getByRole('button', { name: /Жим гантелей/ }))
    field('Повторения', '9')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    void router.navigate(-1)
    const dialog = await screen.findByRole('dialog', { name: 'Сохранение ещё не завершено' })
    expect((within(dialog).getByRole('button', { name: 'Выйти без сохранения' }) as HTMLButtonElement).disabled).toBe(true)
    resolveSave(workout)
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole('heading', { name: 'История' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('preserves precise original instant when re-entering the same wall-clock time', async () => {
    const { api } = setup(workout)
    fireEvent.click(screen.getByRole('button', { name: /^Начало тренировки/ }))
    field('Дата', '2026-10-24')
    field('Дата', '2026-10-25')
    expect((screen.getByLabelText('Смещение UTC') as HTMLSelectElement).value).toBe('+03:00')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(api.replaceWorkout).toHaveBeenCalledWith(workout.id, expect.objectContaining({ startedAt: workout.startedAt })))
  })

})

describe('exercise history in the workout editor', () => {
  const prior = {
    workoutId: 'earlier',
    startedAt: '2026-10-24T21:15:00Z',
    exercises: [{ ...workout.exercises[0], sets: [{ type: 'strength' as const, weightGrams: 0 }] }],
  }
  it('uses exact cutoff and excludes the open workout, confirms before overwriting and preserves missing fields', async () => {
    const listExerciseHistory = vi.fn(async () => ({ items: [prior] }))
    const { api } = setup(workout, {}, { listExerciseHistory })
    fireEvent.click(screen.getByRole('button', { name: /Жим гантелей/ }))
    const panel = within(screen.getByRole('region', { name: 'Прошлое выполнение' }))
    const copy = await panel.findByRole('button', { name: 'Скопировать подходы' })
    expect(listExerciseHistory).toHaveBeenCalledWith(exercise.id, {
      before: workout.startedAt, excludeWorkoutId: workout.id, limit: 1,
    }, expect.any(AbortSignal))
    expect(panel.getByText('0 кг')).toBeTruthy()
    expect(panel.getByText(/00:15/)).toBeTruthy()
    fireEvent.click(copy)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отмена' }))
    expect((screen.getByLabelText('Вес') as HTMLInputElement).value).toBe('10')
    fireEvent.click(copy)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Заменить' }))
    expect((screen.getByLabelText('Вес') as HTMLInputElement).value).toBe('0')
    expect((screen.getByLabelText('Повторения') as HTMLInputElement).value).toBe('8')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(api.replaceWorkout).toHaveBeenCalledWith('w', expect.objectContaining({
      exercises: [{ id: 'old', exerciseId: 's', sets: [{ type: 'strength', repetitions: 8, weightGrams: 0 }] }],
    })))
  })

  it('opens the full list even for a first performance, filters in profile time and follows its cursor', async () => {
    const listExerciseHistory = vi.fn<ExerciseApi['listExerciseHistory']>(async (_, query) => {
      if (query.limit === 1) return { items: [] }
      if (query.cursor) return { items: [prior, { ...prior, workoutId: 'older', startedAt: '2026-10-03T11:00:00Z' }] }
      return { items: [prior], nextCursor: 'page-two' }
    })
    setup(workout, {}, { listExerciseHistory })
    fireEvent.click(screen.getByRole('button', { name: /Жим гантелей/ }))
    await screen.findByText('До этой тренировки записанных результатов нет.')
    fireEvent.click(screen.getByRole('button', { name: 'Вся история' }))
    const dialog = within(screen.getByRole('dialog', { name: 'История упражнения: Жим гантелей' }))
    fireEvent.change(dialog.getByLabelText('С даты'), { target: { value: '2026-10-01' } })
    fireEvent.change(dialog.getByLabelText('По дату'), { target: { value: '2026-10-25' } })
    fireEvent.click(await dialog.findByRole('button', { name: 'Показать ещё' }))
    await waitFor(() => expect(listExerciseHistory).toHaveBeenCalledWith('s', {
      excludeWorkoutId: 'w', from: '2026-09-30T21:00:00Z', before: '2026-10-25T22:00:00Z', cursor: 'page-two',
    }, expect.any(AbortSignal)))
    await dialog.findByText(/14:00/)
    expect(dialog.getAllByText(/00:15/)).toHaveLength(1)
    fireEvent.change(dialog.getByLabelText('По дату'), { target: { value: '2026-09-21' } })
    expect(dialog.getByRole('alert').textContent).toContain('Проверьте даты')
    expect(dialog.queryByText(/14:00/)).toBeNull()
  })
})
