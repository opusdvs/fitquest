import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ExerciseApi } from '../../entities/exercise'
import type { WorkoutApi } from '../../entities/workout'
import { ApiError, type Exercise, type Workout } from '../../shared/api'
import { WorkoutEditor } from '.'

const exercise: Exercise = { id: 's', name: 'Жим гантелей', categoryId: 'cat', scope: 'preset', type: 'strength', alternatives: [], equipment: [], favorite: false }
const cardio: Exercise = { ...exercise, id: 'c', name: 'Бег', type: 'cardio', categoryId: 'cardio' }
const workout: Workout = { id: 'w', startedAt: '2026-10-25T00:30:22.123456Z', exercises: [{ id: 'old', exerciseId: exercise.id, name: exercise.name, type: 'strength', sets: [{ type: 'strength', repetitions: 8, weightGrams: 10000 }] }] }

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
  }
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function setup(existing: Workout = { ...workout, exercises: [] }, overrides: Partial<WorkoutApi> = {}, exerciseOverrides: Partial<ExerciseApi> = {}) {
  const api: WorkoutApi = {
    listWorkouts: vi.fn(async () => ({ items: [] })),
    getWorkout: vi.fn(async () => workout),
    createWorkout: vi.fn(async () => workout),
    replaceWorkout: vi.fn<WorkoutApi['replaceWorkout']>(async (id, body) => ({
      ...body, id, exercises: body.exercises.map((item, index) => {
        const original = existing.exercises.find(previous => previous.id === item.id)
        const catalog = item.exerciseId === cardio.id ? cardio : exercise
        return { ...item, name: original?.name ?? catalog.name, type: original?.type ?? catalog.type, id: item.id ?? `created-${index}` }
      }),
    })),
    deleteWorkout: vi.fn(async () => undefined),
    ...overrides,
  }
  const exerciseApi: ExerciseApi = {
    getExerciseDetails: vi.fn(async () => { throw new Error('Unexpected exercise details request') }),
    listExerciseHistory: vi.fn(async () => ({ items: [] })),
    listCategories: vi.fn(async () => [{ id: 'cat', code: 'cat', name: 'Грудь' }, { id: 'cardio', code: 'cardio', name: 'Кардио' }]),
    listExercises: vi.fn(async filters => [exercise, cardio].filter(item => item.categoryId === filters.categoryId)),
    createExercise: vi.fn(async body => ({ ...body, id: 'personal', scope: 'personal', alternatives: body.alternatives ?? [], equipment: body.equipment ?? [], favorite: false })),
    setFavorite: vi.fn(async () => undefined),
    ...exerciseOverrides,
  }
  const saved = vi.fn()
  const router = createMemoryRouter([
    { path: '/calendar', element: <h1>Календарь</h1> },
    { path: '/editor', element: <WorkoutEditor api={api} exerciseApi={exerciseApi} timeZone="Europe/Vilnius" workout={existing} onSaved={saved} /> },
  ], { initialEntries: ['/calendar', '/editor'] })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
  return { api, exerciseApi, saved, router }
}
async function add(name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Добавить упражнение' }))
  const dialog = screen.getByRole('dialog')
  fireEvent.click(await within(dialog).findByRole('button', { name: name === cardio.name ? 'Кардио' : 'Грудь' }))
  fireEvent.click(await within(dialog).findByRole('button', { name: value => value.startsWith(name) }))
}
function field(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function setButton(index = 1, exerciseName = exercise.name) {
  return screen.getByRole('button', { name: name => name.startsWith(`Подход №${index}: ${exerciseName} `) })
}

async function openPreviousDialog(name = exercise.name) {
  const card = within(screen.getByRole('region', { name }))
  const trigger = card.getByRole('button', { name: 'Действия упражнения' })
  fireEvent.click(trigger)
  const previous = card.getByRole('button', { name: 'Прошлое выполнение' })
  await waitFor(() => expect(previous.getAttribute('aria-disabled')).toBe('false'))
  fireEvent.click(previous)
  const dialog = within(await screen.findByRole('dialog', { name: `Прошлое выполнение: ${name}` }))
  return { dialog, trigger }
}

function editRepetitions(value: string) {
  fireEvent.click(setButton())
  field('Повторения', value)
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
}

describe('workout editor', () => {
  it('returns from category selection without saving and replaces an exercise only after choosing a new one', async () => {
    const { api } = setup(workout)
    const card = within(screen.getByRole('region', { name: exercise.name }))
    const trigger = card.getByRole('button', { name: 'Действия упражнения' })
    fireEvent.click(trigger)
    fireEvent.click(card.getByRole('button', { name: 'Заменить упражнение' }))
    const picker = within(screen.getByRole('dialog', { name: 'Выбрать упражнение' }))
    fireEvent.click(await picker.findByRole('button', { name: 'Кардио' }))
    await picker.findByText(cardio.name)
    fireEvent.click(picker.getByRole('button', { name: 'Назад' }))
    fireEvent.click(picker.getByRole('button', { name: 'Грудь' }))
    await picker.findByText(exercise.name)
    expect(api.replaceWorkout).not.toHaveBeenCalled()
    fireEvent.click(picker.getByRole('button', { name: 'Назад' }))
    fireEvent.click(picker.getByRole('button', { name: 'Кардио' }))
    fireEvent.click(await picker.findByRole('button', { name: value => value.startsWith(cardio.name) }))
    await waitFor(() => expect(api.replaceWorkout).toHaveBeenCalledExactlyOnceWith(workout.id, {
      startedAt: workout.startedAt,
      exercises: [{ id: 'old', exerciseId: cardio.id, sets: [] }],
    }))
  })

  it('opens personal exercise creation with the selected category and cancels without changing the workout', async () => {
    const { api, exerciseApi } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Добавить упражнение' }))
    const picker = within(screen.getByRole('dialog', { name: 'Выбрать упражнение' }))
    fireEvent.click(await picker.findByRole('button', { name: 'Грудь' }))
    const opener = picker.getByRole('button', { name: 'Создать личное упражнение' })
    fireEvent.click(opener)
    const create = within(screen.getByRole('dialog', { name: 'Создать личное упражнение' }))
    expect(create.getByLabelText('Категория')).toHaveProperty('value', exercise.categoryId)
    fireEvent.click(create.getByRole('button', { name: 'Отмена' }))
    await waitFor(() => expect(document.activeElement).toBe(opener))
    expect(picker.getByRole('heading', { name: 'Грудь' })).toBeTruthy()
    expect(api.replaceWorkout).not.toHaveBeenCalled()
    expect(exerciseApi.createExercise).not.toHaveBeenCalled()
  })

  it('validates date and time when editing a saved empty workout', async () => {
    const emptyWorkout = { ...workout, startedAt: '2026-12-02T06:30:00Z', exercises: [] }
    const { api, saved } = setup(emptyWorkout)
    expect(screen.getByText('Пока нет упражнений')).toBeTruthy()
    expect(screen.getByText('Упражнения можно добавить сейчас или позже.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Начало тренировки/ }))
    field('Дата', '')
    fireEvent.blur(screen.getByLabelText('Дата'))
    expect(api.replaceWorkout).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Дата').getAttribute('aria-invalid')).toBe('true')
    field('Дата', '2026-12-02')
    field('Время', '')
    fireEvent.blur(screen.getByLabelText('Время'))
    expect(api.replaceWorkout).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Время').getAttribute('aria-invalid')).toBe('true')
    field('Время', '09:30')
    fireEvent.blur(screen.getByLabelText('Время'))
    await waitFor(() => expect(saved).toHaveBeenCalledWith({ ...emptyWorkout, startedAt: '2026-12-02T07:30:00Z' }))
    expect(api.replaceWorkout).toHaveBeenCalledExactlyOnceWith(workout.id, { startedAt: '2026-12-02T07:30:00Z', exercises: [] })
    expect(api.createWorkout).not.toHaveBeenCalled()
  })

  it('adds an empty set and shows placeholders until values are provided', async () => {
    setup(workout)
    expect(setButton().textContent).toContain('10 кг')
    const opener = screen.getByRole('button', { name: 'Добавить подход' })
    fireEvent.click(opener)
    const dialog = within(screen.getByRole('dialog', { name: 'Подход №2' }))
    fireEvent.click(dialog.getByRole('button', { name: 'Добавить' }))
    await waitFor(() => expect(document.activeElement).toBe(opener))
    expect(setButton(2).textContent?.match(/—/g)).toHaveLength(2)
  })

  it('edits only the second set of the second exercise, preserving focus and cancelled values', async () => {
    const second = { ...workout.exercises[0], id: 'second', exerciseId: 's2', name: 'Жим лёжа',
      sets: [{ type: 'strength' as const, repetitions: 4 }, { type: 'strength' as const, repetitions: 7, weightGrams: 0 }] }
    const { api } = setup({ ...workout, exercises: [...workout.exercises, second] })
    const opener = setButton(2, second.name)
    expect(opener.textContent).toContain('0 кг')
    expect(setButton(1, second.name).textContent).toContain('—')
    expect(setButton(1).textContent).toContain('10 кг')
    fireEvent.click(opener)
    expect(screen.getByLabelText('Повторения')).toHaveProperty('value', '7')
    expect(screen.getByLabelText('Вес')).toHaveProperty('value', '0')
    field('Повторения', '15')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отмена' }))
    await waitFor(() => expect(document.activeElement).toBe(opener))
    fireEvent.click(opener)
    expect(screen.getByLabelText('Повторения')).toHaveProperty('value', '7')
    field('Повторения', '10001')
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
    const repetitions = within(screen.getByRole('dialog')).getByLabelText('Повторения')
    expect(repetitions.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(repetitions)
    field('Повторения', '15')
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
    await waitFor(() => expect(document.activeElement).toBe(opener))
    expect(api.replaceWorkout).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(api.replaceWorkout).toHaveBeenCalledWith(workout.id, {
      startedAt: workout.startedAt,
      exercises: [
        { id: 'old', exerciseId: exercise.id, sets: workout.exercises[0].sets },
        { id: second.id, exerciseId: second.exerciseId, sets: [second.sets[0], { ...second.sets[1], repetitions: 15 }] },
      ],
    }))
  })

  it('shows the selected exercise history only in its dialog and returns focus to its menu trigger', async () => {
    const second = { ...workout.exercises[0], id: 'second', exerciseId: 's2', name: 'Тяга' }
    const previous = { workoutId: 'earlier', startedAt: '2026-10-24T21:15:00Z',
      exercises: [{ ...second, sets: [{ type: 'strength' as const, repetitions: 7 }] }] }
    const { api } = setup({ ...workout, exercises: [...workout.exercises, second] }, {}, {
      listExerciseHistory: vi.fn(async id => ({ items: id === second.exerciseId ? [previous] : [] })),
    })
    const first = within(screen.getByRole('region', { name: exercise.name }))
    const card = within(screen.getByRole('region', { name: second.name }))
    fireEvent.click(first.getByRole('button', { name: 'Действия упражнения' }))
    const emptyMenu = within(first.getByRole('group', { name: 'Действия упражнения' }))
    const unavailableHistory = emptyMenu.getByRole('button', { name: 'Прошлое выполнение' })
    expect(unavailableHistory.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(unavailableHistory)
    expect(first.getByRole('group', { name: 'Действия упражнения' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })

    const { dialog, trigger } = await openPreviousDialog(second.name)
    expect(card.queryByRole('group', { name: 'Действия упражнения' })).toBeNull()
    expect(dialog.getByRole('listitem').textContent).toBe('7 повт.')
    expect(dialog.getByText(/00:15/).getAttribute('datetime')).toBe(previous.startedAt)
    expect(dialog.getByRole('button', { name: 'Скопировать подходы' })).toBeTruthy()
    expect(dialog.getByRole('button', { name: 'Вся история' })).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Закрыть' }))
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    expect(screen.queryByRole('dialog')).toBeNull()
    for (const exerciseCard of [first, card]) {
      expect(exerciseCard.queryByRole('button', { name: /Вся история|Действия истории/ })).toBeNull()
      expect(exerciseCard.queryByRole('region', { name: 'Прошлое выполнение' })).toBeNull()
      expect(exerciseCard.queryByText('7 повт.')).toBeNull()
    }
    expect(api.replaceWorkout).not.toHaveBeenCalled()
  })

  it('opens a distance-only cardio set, preserving zero and allowing the last value to be cleared', async () => {
    const { api } = setup({ ...workout, exercises: [
      { id: 'cycling', exerciseId: cardio.id, name: cardio.name, type: 'cardio', sets: [{ type: 'cardio', distanceMeters: 0 }] },
    ] })
    const opener = setButton(1, cardio.name)
    expect(opener.textContent).toContain('—')
    expect(opener.textContent).toContain('0 км')
    fireEvent.click(opener)
    const dialog = within(screen.getByRole('dialog', { name: 'Подход №1' }))
    expect(dialog.getByLabelText('Минуты')).toHaveProperty('value', '')
    expect(dialog.getByLabelText('Секунды')).toHaveProperty('value', '')
    expect(dialog.getByLabelText('Дистанция')).toHaveProperty('value', '0')
    field('Дистанция', '')
    fireEvent.click(dialog.getByRole('button', { name: 'Применить' }))
    expect(opener.textContent?.match(/—/g)).toHaveLength(2)
    await waitFor(() => expect(api.replaceWorkout).toHaveBeenCalledWith(workout.id, {
      startedAt: workout.startedAt, exercises: [{ id: 'cycling', exerciseId: cardio.id, sets: [{ type: 'cardio' }] }],
    }))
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

  it('shows a server-side error for the affected saved set', async () => {
    const message = 'Проверьте вес подхода.'
    const error = new ApiError(422, {
      code: 'validation_failed', message: 'Проверьте поля.', requestId: 'request',
      fieldErrors: [{ location: 'body', field: '/exercises/0/sets/0/weightGrams', message }],
    })
    setup(workout, { replaceWorkout: vi.fn().mockRejectedValue(error) })
    editRepetitions('11')
    const opener = setButton()
    await screen.findByText(message)
    await waitFor(() => expect(document.activeElement).toBe(opener))
    fireEvent.click(opener)
    const dialog = within(screen.getByRole('dialog', { name: 'Подход №1' }))
    expect(dialog.getByText(message)).toBeTruthy()
    expect(dialog.getByLabelText('Вес').getAttribute('aria-invalid')).toBe('true')
  })

  it('retains the server error on an unchanged weight when adding a set or editing repetitions', async () => {
    const message = 'Проверьте вес подхода.'
    const error = new ApiError(422, {
      code: 'validation_failed', message: 'Проверьте поля.', requestId: 'request',
      fieldErrors: [{ location: 'body', field: '/exercises/0/sets/0/weightGrams', message }],
    })
    setup(workout, { replaceWorkout: vi.fn().mockRejectedValue(error) })
    editRepetitions('11')
    await screen.findByText(message)
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подход' }))
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }))
    await waitFor(() => expect(setButton(1).getAttribute('aria-invalid')).toBe('true'))
    await waitFor(() => expect(setButton(1).matches(':disabled')).toBe(false))
    expect(setButton(2).getAttribute('aria-invalid')).not.toBe('true')

    fireEvent.click(setButton(1))
    field('Повторения', '15')
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(setButton(1).textContent).toContain('15 повт.')
    await waitFor(() => expect(setButton(1).getAttribute('aria-invalid')).toBe('true'))
    await waitFor(() => expect(setButton(1).matches(':disabled')).toBe(false))
    fireEvent.click(setButton(1))
    const dialog = within(screen.getByRole('dialog', { name: 'Подход №1' }))
    expect(dialog.getByText(message)).toBeTruthy()
    expect(dialog.getByLabelText('Вес').getAttribute('aria-invalid')).toBe('true')
    field('Вес', '11')
    fireEvent.click(dialog.getByRole('button', { name: 'Применить' }))
    expect(setButton(1).getAttribute('aria-invalid')).not.toBe('true')
  })

  it('adds mixed exercises to a saved workout, validates precision and preserves optional distance', async () => {
    const { api, saved } = setup()
    fireEvent.click(screen.getByRole('button', { name: /^Начало тренировки/ }))
    field('Дата', '2026-12-02')
    field('Время', '08:30')
    fireEvent.blur(screen.getByLabelText('Время'))
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
    await add(exercise.name)
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подход', description: exercise.name }))
    field('Повторения', '8')
    field('Вес', '22,5001')
    const strengthDialog = within(screen.getByRole('dialog'))
    fireEvent.click(strengthDialog.getByRole('button', { name: 'Добавить' }))
    expect(strengthDialog.getByLabelText('Вес').getAttribute('aria-invalid')).toBe('true')
    field('Вес', '22,501')
    fireEvent.click(strengthDialog.getByRole('button', { name: 'Добавить' }))
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(3))
    await add(cardio.name)
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(4))
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подход', description: cardio.name }))
    field('Минуты', '10')
    field('Секунды', '20')
    field('Дистанция', '0')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Добавить' }))
    expect(api.createWorkout).not.toHaveBeenCalled()
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(5))
    expect(api.replaceWorkout).toHaveBeenLastCalledWith(workout.id, { startedAt: '2026-12-02T06:30:00Z', exercises: [
      { id: 'created-0', exerciseId: exercise.id, sets: [{ type: 'strength', repetitions: 8, weightGrams: 22501 }] },
      { id: 'created-1', exerciseId: cardio.id, sets: [{ type: 'cardio', durationSeconds: 620, distanceMeters: 0 }] },
    ] })
    expect(screen.getByRole('heading', { name: 'Тренировка' })).toBeTruthy()
  })

  it('provides exercise context and keeps keyboard focus after removal', async () => {
    const { api, saved } = setup(workout)
    fireEvent.click(setButton())
    const dialog = within(screen.getByRole('dialog', { name: 'Подход №1' }))
    expect(dialog.getByText(exercise.name)).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Удалить подход' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Добавить подход' })))
    fireEvent.click(screen.getByRole('button', { name: /Действия упражнения/ }))
    const remove = screen.getByRole('button', { name: 'Удалить упражнение' })
    expect(remove.matches(':disabled')).toBe(false)
    fireEvent.click(remove)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Добавить упражнение' })))
    await waitFor(() => expect(saved).toHaveBeenLastCalledWith({ ...workout, exercises: [] }))
    expect(api.replaceWorkout).toHaveBeenLastCalledWith(workout.id, { startedAt: workout.startedAt, exercises: [] })
    expect(screen.getByText('Пока нет упражнений')).toBeTruthy()
    expect(screen.queryByRole('region', { name: exercise.name })).toBeNull()
    expect(api.deleteWorkout).not.toHaveBeenCalled()
    await add(exercise.name)
    await waitFor(() => expect(api.replaceWorkout).toHaveBeenLastCalledWith(workout.id, {
      startedAt: workout.startedAt, exercises: [{ exerciseId: exercise.id, sets: [] }],
    }))
    await waitFor(() => expect(saved).toHaveBeenLastCalledWith({ ...workout, exercises: [
      { ...workout.exercises[0], id: 'created-0', sets: [] },
    ] }))
    expect(screen.queryByText('Пока нет упражнений')).toBeNull()
  })

  it('preserves exact instant and historical id on unchanged time', async () => {
    const { api, saved } = setup(workout)
    editRepetitions('12')
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
    expect(api.replaceWorkout).toHaveBeenCalledWith(workout.id, { startedAt: workout.startedAt, exercises: [{ id: 'old', exerciseId: exercise.id, sets: [{ type: 'strength', repetitions: 12, weightGrams: 10000 }] }] })
  })

  it('allows explicit alternate offset after editing fold and rejects gap', async () => {
    const { api } = setup(workout)
    fireEvent.click(screen.getByRole('button', { name: /^Начало тренировки/ }))
    field('Дата', '2026-03-29')
    fireEvent.blur(screen.getByLabelText('Время'))
    expect(api.replaceWorkout).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Время').getAttribute('aria-invalid')).toBe('true')
    field('Дата', '2026-10-25')
    expect(screen.getByLabelText('Смещение UTC')).toBeTruthy()
    field('Смещение UTC', '+02:00')
    fireEvent.blur(screen.getByLabelText('Время'))
    await waitFor(() => expect(api.replaceWorkout).toHaveBeenCalledWith(workout.id, expect.objectContaining({ startedAt: '2026-10-25T01:30:00Z' })))
  })

  it('preserves draft on unknown result and confirms browser back', async () => {
    const { api, router } = setup(workout, { replaceWorkout: vi.fn(async () => { throw new ApiError(0, undefined) }) })
    editRepetitions('10')
    expect(await screen.findByRole('link', { name: /Проверить тренировку/ })).toBeTruthy()
    expect(api.replaceWorkout).toHaveBeenCalledTimes(1)
    expect(setButton().textContent).toContain('10 повт.')
    void router.navigate(-1)
    expect(await screen.findByRole('dialog')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Продолжить редактирование' }))
    expect(setButton().textContent).toContain('10 повт.')
    void router.navigate(-1)
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'Выйти без сохранения' }))
    expect(await screen.findByRole('heading', { name: 'Календарь' })).toBeTruthy()
  })
  it('treats gateway errors as unknown and focuses the check action notice', async () => {
    const { api } = setup(workout, { replaceWorkout: vi.fn(async () => { throw new ApiError(502, undefined) }) })
    editRepetitions('9')
    const check = await screen.findByRole('link', { name: /Проверить тренировку/ })
    expect(check.getAttribute('target')).toBe('_blank')
    expect(check.getAttribute('href')).toBe('/workouts/w')
    expect(api.replaceWorkout).toHaveBeenCalledTimes(1)
    expect(setButton().textContent).toContain('9 повт.')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('alert')))
  })

  it('blocks navigation while saving and navigates normally after successful response', async () => {
    let resolveSave: (value: Workout) => void = () => undefined
    const response = new Promise<Workout>(resolve => { resolveSave = resolve })
    const { router, saved } = setup(workout, { replaceWorkout: vi.fn(() => response) })
    editRepetitions('9')
    void router.navigate(-1)
    const dialog = await screen.findByRole('dialog', { name: 'Сохранение ещё не завершено' })
    expect((within(dialog).getByRole('button', { name: 'Выйти без сохранения' }) as HTMLButtonElement).disabled).toBe(true)
    resolveSave(workout)
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole('heading', { name: 'Календарь' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('stops queued writes on an unknown result and retries the latest local edit explicitly', async () => {
    let fail!: (cause: Error) => void
    const savedWorkout: Workout = { ...workout, exercises: [
      { ...workout.exercises[0], sets: [{ type: 'strength', repetitions: 11, weightGrams: 10000 }] },
    ] }
    const replaceWorkout = vi.fn<WorkoutApi['replaceWorkout']>()
      .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
      .mockResolvedValueOnce(savedWorkout)
    setup(workout, { replaceWorkout })
    editRepetitions('9')
    editRepetitions('10')
    expect(replaceWorkout).toHaveBeenCalledTimes(1)
    fail(new ApiError(502, undefined))
    await screen.findByRole('link', { name: /Проверить тренировку/ })
    expect(setButton().textContent).toContain('10 повт.')
    editRepetitions('11')
    expect(replaceWorkout).toHaveBeenCalledTimes(1)
    const retry = screen.getByRole('button', { name: 'Повторить сохранение' })
    retry.focus()
    fireEvent.click(retry)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Тренировка' })))
    expect(replaceWorkout).toHaveBeenCalledTimes(2)
    expect(replaceWorkout.mock.calls[1][1].exercises[0].sets).toEqual(savedWorkout.exercises[0].sets)
    expect(screen.queryByRole('button', { name: 'Повторить сохранение' })).toBeNull()
  })

  it('accepts a second action during the date PATCH and reuses server IDs for queued edits', async () => {
    const complete: Array<(saved: Workout) => void> = []
    const replaceWorkout = vi.fn<WorkoutApi['replaceWorkout']>(() => new Promise(resolve => complete.push(resolve)))
    const { saved } = setup(workout, { replaceWorkout })
    fireEvent.click(screen.getByRole('button', { name: /^Начало тренировки/ }))
    field('Время', '12:00')
    fireEvent.blur(screen.getByLabelText('Время'), { relatedTarget: screen.getByRole('button', { name: 'Добавить упражнение' }) })
    await add(cardio.name)
    expect(replaceWorkout).toHaveBeenCalledTimes(1)
    const startedAt = replaceWorkout.mock.calls[0][1].startedAt
    complete[0]({ ...workout, startedAt })
    await waitFor(() => expect(replaceWorkout).toHaveBeenCalledTimes(2))
    expect(replaceWorkout.mock.calls[1][1].exercises[1]).toEqual({ exerciseId: cardio.id, sets: [] })

    const card = within(screen.getByRole('region', { name: cardio.name }))
    fireEvent.click(card.getByRole('button', { name: 'Добавить подход' }))
    field('Дистанция', '3')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Добавить' }))
    const added = { exerciseId: cardio.id, id: 'assigned', name: cardio.name, type: cardio.type, sets: [] }
    complete[1]({ ...workout, startedAt, exercises: [...workout.exercises, added] })
    await waitFor(() => expect(replaceWorkout).toHaveBeenCalledTimes(3))
    expect(replaceWorkout.mock.calls[2][1].exercises[1]).toEqual({
      id: 'assigned', exerciseId: cardio.id, sets: [{ type: 'cardio', distanceMeters: 3000 }],
    })
    complete[2]({ ...workout, startedAt, exercises: [...workout.exercises, { ...added, sets: [{ type: 'cardio', distanceMeters: 3000 }] }] })
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(3))
    expect(card.getByRole('button', { name: /^Подход №1/ }).textContent).toContain('3 км')
  })

  it('preserves precise original instant when re-entering the same wall-clock time', async () => {
    const { api } = setup(workout)
    fireEvent.click(screen.getByRole('button', { name: /^Начало тренировки/ }))
    field('Дата', '2026-10-24')
    field('Дата', '2026-10-25')
    expect((screen.getByLabelText('Смещение UTC') as HTMLSelectElement).value).toBe('+03:00')
    fireEvent.blur(screen.getByLabelText('Время'))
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
    const { dialog: previous, trigger } = await openPreviousDialog()
    const copy = previous.getByRole('button', { name: 'Скопировать подходы' })
    expect(listExerciseHistory).toHaveBeenCalledWith(exercise.id, {
      before: workout.startedAt, excludeWorkoutId: workout.id, limit: 1,
    }, expect.any(AbortSignal))
    expect(previous.getByRole('listitem').textContent).toBe('0 кг')
    expect(previous.getByText(/00:15/)).toBeTruthy()
    fireEvent.click(copy)
    const confirmation = () => within(screen.getByRole('dialog', { name: 'Заменить введённые значения?' }))
    fireEvent.click(confirmation().getByRole('button', { name: 'Отмена' }))
    expect(api.replaceWorkout).not.toHaveBeenCalled()
    fireEvent.click(copy)
    fireEvent.click(confirmation().getByRole('button', { name: 'Заменить' }))
    await waitFor(() => expect(api.replaceWorkout).toHaveBeenCalledWith('w', expect.objectContaining({
      exercises: [{ id: 'old', exerciseId: 's', sets: [{ type: 'strength', repetitions: 8, weightGrams: 0 }] }],
    })))
    expect(screen.getByRole('dialog', { name: `Прошлое выполнение: ${exercise.name}` })).toBeTruthy()
    fireEvent.click(previous.getByRole('button', { name: 'Закрыть' }))
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    expect(setButton().textContent).toContain('0 кг')
    expect(setButton().textContent).toContain('8 повт.')
  })

  it('opens the full list from the previous performance dialog, filters in profile time and follows its cursor', async () => {
    const listExerciseHistory = vi.fn<ExerciseApi['listExerciseHistory']>(async (_, query) => {
      if (query.limit === 1) return { items: [prior] }
      if (query.cursor) return { items: [prior, { ...prior, workoutId: 'older', startedAt: '2026-10-03T11:00:00Z' }] }
      return { items: [prior], nextCursor: 'page-two' }
    })
    setup(workout, {}, { listExerciseHistory })
    const { dialog: previous } = await openPreviousDialog()
    fireEvent.click(previous.getByRole('button', { name: 'Вся история' }))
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
