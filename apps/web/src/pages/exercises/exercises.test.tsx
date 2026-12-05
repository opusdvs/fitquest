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
const preset: Exercise = { id: 'preset', name: 'Жим гантелей', type: 'strength', categoryId: upper, scope: 'preset', alternatives: ['Жим лёжа'], equipment: ['dumbbell'], movementType: 'multi_joint', favorite: false }
const personal: Exercise = { id: 'personal', name: 'Ходьба', type: 'cardio', categoryId: cardio, scope: 'personal', alternatives: [], equipment: ['bodyweight'], favorite: false }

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
  let items = [{ ...preset }, { ...personal }]
  const api: ExerciseApi = {
    listCategories: vi.fn(async () => categories),
    listExercises: vi.fn(async filters => items.filter(item =>
      (!filters.categoryId || item.categoryId === filters.categoryId) &&
      (!filters.q || [item.name, ...item.alternatives].some(name => name.toLowerCase().includes(filters.q?.toLowerCase() ?? ''))) &&
      (!filters.equipment || item.equipment.includes(filters.equipment)) &&
      (!filters.type || item.type === filters.type) &&
      (!filters.movementType || item.movementType === filters.movementType) &&
      (!filters.favoritesOnly || item.favorite))),
    getExerciseDetails: vi.fn(async () => { throw new Error('Unexpected exercise details request') }),
    listExerciseHistory: vi.fn(async () => ({ items: [] })),
    createExercise: vi.fn(async body => {
      const exercise: Exercise = { ...body, id: 'created', scope: 'personal', alternatives: body.alternatives ?? [], equipment: body.equipment ?? [], favorite: false }
      items.push(exercise)
      return exercise
    }),
    setFavorite: vi.fn(async (id, favorite) => { items = items.map(item => item.id === id ? { ...item, favorite } : item) }),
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
    const search = screen.getByRole('searchbox', { name: 'Поиск упражнений' })
    expect(search.getAttribute('placeholder')).toBe('Поиск упражнений')
    expect(screen.queryByText(/^Найдено:/)).toBeNull()
    const results = await screen.findByText('Результаты: 2')
    expect(results.getAttribute('role')).toBe('status')
    expect(results.classList.contains('fq-visually-hidden')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Фильтры' }))
    expect((screen.getByLabelText('Категория') as HTMLSelectElement).value).toBe('')
    fireEvent.change(screen.getByLabelText('Категория'), { target: { value: cardio } })
    await waitFor(() => expect(screen.queryAllByText(preset.name)).toHaveLength(0))
    expect(screen.getByLabelText('URL').textContent).toBe(`?categoryId=${cardio}`)
    expect((screen.getByLabelText('Категория') as HTMLSelectElement).value).toBe(cardio)
    fireEvent.change(screen.getByLabelText('Категория'), { target: { value: '' } })
    expect(await screen.findAllByText(preset.name)).not.toHaveLength(0)
  })

  it('normalizes invalid filters and never sends invalid UUIDs to the API', async () => {
    const api = catalog('/exercises?categoryId=invalid')
    await screen.findAllByText(preset.name)
    expect(screen.getByLabelText('URL').textContent).toBe('')
    expect(api.listExercises).toHaveBeenCalledWith(expect.objectContaining({ categoryId: undefined }), expect.any(AbortSignal))
  })

  it('preserves a valid unknown filter and offers reset', async () => {
    catalog(`/exercises?categoryId=${unknown}`)
    expect(await screen.findByText('По вашему запросу ничего не найдено')).toBeTruthy()
    expect(screen.getByLabelText('URL').textContent).toBe(`?categoryId=${unknown}`)
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }))
    expect(await screen.findAllByText(preset.name)).not.toHaveLength(0)
  })

  it('combines search and catalog filters and clears them all', async () => {
    const api = catalog()
    await screen.findByText(preset.name)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск упражнений' }), { target: { value: 'Жим лёжа' } })
    fireEvent.click(screen.getByRole('button', { name: 'Фильтры' }))
    fireEvent.change(screen.getByLabelText('Категория'), { target: { value: upper } })
    fireEvent.change(screen.getByLabelText('Оборудование'), { target: { value: 'dumbbell' } })
    fireEvent.change(screen.getByLabelText('Тип упражнения'), { target: { value: 'strength' } })
    fireEvent.change(screen.getByLabelText('Характер упражнения'), { target: { value: 'multi_joint' } })
    await screen.findByText('Результаты: 1')
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Упражнения' })).getAllByRole('listitem')).toHaveLength(1))
    expect(screen.getByText(preset.name)).toBeTruthy()
    expect(screen.queryByText(personal.name)).toBeNull()
    await waitFor(() => expect(api.listExercises).toHaveBeenCalledWith({
      q: 'Жим лёжа', categoryId: upper, equipment: 'dumbbell', type: 'strength', movementType: 'multi_joint',
      favoritesOnly: undefined,
    }, expect.any(AbortSignal)))
    const params = new URLSearchParams(screen.getByLabelText('URL').textContent ?? '')
    expect(params.get('q')).toBe('Жим лёжа')
    expect(params.get('equipment')).toBe('dumbbell')
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Упражнения' })).getAllByRole('listitem')).toHaveLength(2))
    expect(screen.getByLabelText('URL').textContent).toBe('')
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('')
  })

  it('updates a favorite, filters the list, and restores focus after removal', async () => {
    const api = catalog()
    const favorite = await screen.findByRole('button', { name: `Избранное: ${preset.name}` })
    expect(favorite.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(favorite)
    await waitFor(() => expect(favorite.getAttribute('aria-pressed')).toBe('true'))
    expect(api.setFavorite).toHaveBeenCalledWith(preset.id, true)
    fireEvent.click(screen.getByRole('button', { name: 'Избранное' }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Упражнения' })).getAllByRole('listitem')).toHaveLength(1))
    expect(screen.queryByText(personal.name)).toBeNull()
    const remove = await screen.findByRole('button', { name: `Избранное: ${preset.name}` })
    remove.focus()
    fireEvent.click(remove)
    await screen.findByText('По вашему запросу ничего не найдено')
    expect(api.setFavorite).toHaveBeenCalledWith(preset.id, false)
    expect(document.activeElement).toBe(screen.getByRole('searchbox'))
  })

  it('keeps a failed favorite change available for retry', async () => {
    const setFavorite = vi.fn().mockRejectedValue(new ApiError(500, undefined))
    catalog('/exercises', { setFavorite })
    const favorite = await screen.findByRole('button', { name: `Избранное: ${preset.name}` })
    fireEvent.click(favorite)
    expect(await screen.findByText('Не удалось изменить избранное. Повторите попытку.')).toBeTruthy()
    expect(favorite.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(favorite)
    await waitFor(() => expect(setFavorite).toHaveBeenCalledTimes(2))
  })

  it('retries reading failures', async () => {
    const listExercises = vi.fn<ExerciseApi['listExercises']>()
      .mockRejectedValueOnce(new ApiError(500, undefined))
      .mockResolvedValue([preset])
    catalog('/exercises', { listExercises })
    expect(await screen.findByText('Не удалось загрузить каталог')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Упражнения' }))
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

  it('validates duplicate alternative names and submits optional metadata', async () => {
    const api = catalog()
    const form = await openForm()
    fillForm(form, 'Новый жим', upper, 'strength')
    fireEvent.click(form.getByRole('button', { name: 'Дополнительные сведения' }))
    const aliases = form.getByLabelText('Альтернативные названия')
    fireEvent.change(aliases, { target: { value: 'Новый ЖИМ, Жим новый' } })
    fireEvent.click(form.getByRole('button', { name: 'Сохранить' }))
    expect(form.getByText('Названия не должны повторяться.')).toBeTruthy()
    expect(document.activeElement).toBe(aliases)
    expect(api.createExercise).not.toHaveBeenCalled()
    fireEvent.change(aliases, { target: { value: '  Жим новый, Второй жим  ' } })
    fireEvent.click(form.getByRole('checkbox', { name: 'Штанга' }))
    fireEvent.click(form.getByRole('checkbox', { name: 'Гантели' }))
    fireEvent.change(form.getByLabelText('Характер упражнения'), { target: { value: 'multi_joint' } })
    fireEvent.click(form.getByRole('button', { name: 'Сохранить' }))
    await screen.findByText('Упражнение добавлено.')
    expect(api.createExercise).toHaveBeenCalledWith({
      name: 'Новый жим', categoryId: upper, type: 'strength', alternatives: ['Жим новый', 'Второй жим'],
      equipment: ['barbell', 'dumbbell'], movementType: 'multi_joint',
    })
  })

  it('associates an equipment error with the focused checkbox and its group', async () => {
    const message = 'Проверьте оборудование.'
    catalog('/exercises', {
      createExercise: vi.fn().mockRejectedValue(new ApiError(422, {
        code: 'validation_failed', message: 'Проверьте поля.', requestId: 'req',
        fieldErrors: [{ location: 'body', field: '/equipment/0', message }],
      })),
    })
    const form = await openForm()
    fillForm(form, 'Упражнение', upper, 'strength')
    fireEvent.click(form.getByRole('button', { name: 'Сохранить' }))
    const error = await form.findByText(message)
    const group = form.getByRole('group', { name: 'Оборудование' })
    const first = form.getByRole('checkbox', { name: 'Штанга' })
    await waitFor(() => expect(document.activeElement).toBe(first))
    expect(group.getAttribute('aria-invalid')).toBe('true')
    expect(first.getAttribute('aria-invalid')).toBe('true')
    expect(group.getAttribute('aria-describedby')).toBe(error.id)
    expect(first.getAttribute('aria-describedby')).toBe(error.id)
    fireEvent.click(first)
    expect(form.queryByText(message)).toBeNull()
    expect(first.getAttribute('aria-invalid')).toBeNull()
  })

  it('omits movement type when the user switches a personal exercise to cardio', async () => {
    const api = catalog()
    const form = await openForm()
    fillForm(form, 'Новое кардио', cardio, 'strength')
    fireEvent.click(form.getByRole('button', { name: 'Дополнительные сведения' }))
    fireEvent.change(form.getByLabelText('Характер упражнения'), { target: { value: 'multi_joint' } })
    fireEvent.change(form.getByLabelText('Тип упражнения'), { target: { value: 'cardio' } })
    expect(form.queryByLabelText('Характер упражнения')).toBeNull()
    fireEvent.click(form.getByRole('button', { name: 'Сохранить' }))
    await screen.findByText('Упражнение добавлено.')
    expect(api.createExercise).toHaveBeenCalledWith({ name: 'Новое кардио', categoryId: cardio, type: 'cardio' })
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
