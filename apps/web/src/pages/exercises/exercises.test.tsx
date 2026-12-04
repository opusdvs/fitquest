import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ExerciseApi } from '../../entities/exercise'
import { ApiError, type Exercise, type ExerciseCategory } from '../../shared/api'
import { ExercisesPage } from '.'

const upper = '00000000-0000-0000-0000-000000000001'
const cardio = '00000000-0000-0000-0000-000000000002'
const unknown = '00000000-0000-0000-0000-000000000003'
const categories: ExerciseCategory[] = [
  { id: upper, code: 'upper', name: 'Верх тела' },
  { id: cardio, code: 'cardio', name: 'Кардио' },
]
const preset: Exercise = { id: 'preset', name: 'Жим гантелей', type: 'strength', categoryId: upper, scope: 'preset' }
const personal: Exercise = { id: 'personal', name: 'Ходьба', type: 'cardio', categoryId: cardio, scope: 'personal' }

// JSDOM does not implement native modal methods; browser behavior is covered by E2E.
beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
  }
})
afterEach(cleanup)

function Location() {
  const location = useLocation()
  return <output aria-label="URL">{location.search}</output>
}

function catalog(path = '/exercises', overrides: Partial<ExerciseApi> = {}) {
  const items = [preset, personal]
  const api: ExerciseApi = {
    listCategories: vi.fn(async () => categories),
    listExercises: vi.fn(async categoryId => items.filter(item => !categoryId || item.categoryId === categoryId)),
    listExerciseHistory: vi.fn(async () => ({ items: [] })),
    createExercise: vi.fn(async body => {
      const exercise: Exercise = { ...body, id: 'created', scope: 'personal' }
      items.push(exercise)
      return exercise
    }),
    ...overrides,
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><ExercisesPage api={api} /><Location /></MemoryRouter></QueryClientProvider>)
  return api
}

async function openForm() {
  const trigger = await screen.findByRole('button', { name: 'Создать личное упражнение' })
  await waitFor(() => expect((trigger as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(trigger)
  const dialog = await screen.findByRole('dialog')
  return within(dialog)
}

function fillForm(form: ReturnType<typeof within>, name = 'Новое упражнение', categoryId = cardio, type = 'cardio') {
  fireEvent.change(form.getByLabelText('Название'), { target: { value: name } })
  fireEvent.change(form.getByLabelText('Категория'), { target: { value: categoryId } })
  fireEvent.change(form.getByLabelText('Тип упражнения'), { target: { value: type } })
}

describe('exercise catalog', () => {
  it('loads all visible scopes, then selects categories via URL', async () => {
    catalog()
    expect(await screen.findAllByText(preset.name)).not.toHaveLength(0)
    expect(screen.getAllByText(personal.name)).not.toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Все категории' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Кардио' }))
    await waitFor(() => expect(screen.queryAllByText(preset.name)).toHaveLength(0))
    expect(screen.getByLabelText('URL').textContent).toBe(`?categoryId=${cardio}`)
    expect(screen.getByRole('button', { name: 'Кардио' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Все категории' }))
    expect(await screen.findAllByText(preset.name)).not.toHaveLength(0)
  })

  it('normalizes invalid filters and never sends invalid UUIDs to the API', async () => {
    const api = catalog('/exercises?categoryId=invalid')
    await screen.findAllByText(preset.name)
    expect(screen.getByLabelText('URL').textContent).toBe('')
    expect(api.listExercises).toHaveBeenCalledWith(undefined, expect.any(AbortSignal))
  })

  it('preserves a valid unknown filter and offers reset', async () => {
    catalog(`/exercises?categoryId=${unknown}`)
    expect(await screen.findByText('В этой категории нет упражнений')).toBeTruthy()
    expect(screen.getByLabelText('URL').textContent).toBe(`?categoryId=${unknown}`)
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтр' }))
    expect(await screen.findAllByText(preset.name)).not.toHaveLength(0)
  })

  it('retries reading failures', async () => {
    const listExercises = vi.fn<ExerciseApi['listExercises']>()
      .mockRejectedValueOnce(new ApiError(500, undefined))
      .mockResolvedValue([preset])
    catalog('/exercises', { listExercises })
    expect(await screen.findByText('Не удалось загрузить каталог')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(await screen.findAllByText(preset.name)).not.toHaveLength(0)
  })

  it('does not offer creation without categories', async () => {
    catalog('/exercises', { listCategories: async () => [], listExercises: async () => [] })
    expect(await screen.findByText('Нет доступных категорий')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Создать личное упражнение' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('validates fields, prevents double submission and refreshes after creation', async () => {
    const api = catalog()
    const form = await openForm()
    const save = form.getByRole('button', { name: 'Сохранить' })
    fireEvent.click(save)
    expect(form.getByText('Введите название от 1 до 120 символов.')).toBeTruthy()
    expect(document.activeElement).toBe(form.getByLabelText('Название'))
    expect(api.createExercise).not.toHaveBeenCalled()
    fillForm(form, '  Новое упражнение  ')
    fireEvent.click(save)
    fireEvent.click(save)
    await screen.findByText('Упражнение добавлено.')
    expect(api.createExercise).toHaveBeenCalledTimes(1)
    expect(api.createExercise).toHaveBeenCalledWith({ name: 'Новое упражнение', categoryId: cardio, type: 'cardio' })
    expect(await screen.findAllByText('Новое упражнение')).not.toHaveLength(0)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('preserves filter and explains when the created item is hidden', async () => {
    catalog(`/exercises?categoryId=${upper}`)
    const form = await openForm()
    fillForm(form)
    fireEvent.click(form.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByText(/Найдите его в категории «Кардио»/)).toBeTruthy()
    expect(screen.getByLabelText('URL').textContent).toBe(`?categoryId=${upper}`)
    expect(screen.queryAllByText('Новое упражнение')).toHaveLength(0)
  })

  it('refreshes categories after a 404 while keeping the other fields', async () => {
    const listCategories = vi.fn<ExerciseApi['listCategories']>()
      .mockResolvedValueOnce(categories)
      .mockResolvedValue([categories[0]])
    catalog('/exercises', { listCategories, createExercise: vi.fn().mockRejectedValue(new ApiError(404, undefined)) })
    const form = await openForm()
    fillForm(form)
    fireEvent.click(form.getByRole('button', { name: 'Сохранить' }))
    expect(await form.findByText('Категория недоступна. Выберите другую категорию.')).toBeTruthy()
    await waitFor(() => expect(listCategories).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(within(form.getByLabelText('Категория')).queryByRole('option', { name: 'Кардио' })).toBeNull())
    expect((form.getByLabelText('Название') as HTMLInputElement).value).toBe('Новое упражнение')
    expect((form.getByLabelText('Тип упражнения') as HTMLSelectElement).value).toBe('cardio')
    expect((form.getByLabelText('Категория') as HTMLSelectElement).value).toBe('')
  })

  it('focuses the first invalid select after the server rejects validation', async () => {
    const createExercise = vi.fn().mockRejectedValue(new ApiError(422, {
      code: 'validation_failed', message: 'Проверьте поля.', requestId: 'request',
      fieldErrors: [
        { location: 'body', field: '/type', message: 'Недопустимый тип.' },
        { location: 'body', field: '/categoryId', message: 'Недопустимая категория.' },
      ],
    }))
    catalog('/exercises', { createExercise })
    const form = await openForm()
    fillForm(form)
    fireEvent.click(form.getByRole('button', { name: 'Сохранить' }))
    expect(await form.findByText('Недопустимая категория.')).toBeTruthy()
    expect(form.getByText('Недопустимый тип.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(form.getByLabelText('Категория')))
    expect((form.getByLabelText('Категория') as HTMLSelectElement).value).toBe(cardio)
    expect((form.getByLabelText('Тип упражнения') as HTMLSelectElement).value).toBe('cardio')
  })

  it('keeps an unsuccessful network request editable without automatic retry', async () => {
    const createExercise = vi.fn().mockRejectedValue(new ApiError(0, undefined))
    catalog('/exercises', { createExercise })
    const form = await openForm()
    fillForm(form)
    fireEvent.click(form.getByRole('button', { name: 'Сохранить' }))
    expect(await form.findByRole('alert')).toBeTruthy()
    expect(createExercise).toHaveBeenCalledTimes(1)
    expect((form.getByLabelText('Название') as HTMLInputElement).value).toBe('Новое упражнение')
    fireEvent.click(form.getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
