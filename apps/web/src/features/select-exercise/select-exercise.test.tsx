import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { categoryQueryKey, exerciseQueryKey, type ExerciseApi } from '../../entities/exercise'
import type { Exercise, ExerciseCategory } from '../../shared/api'
import { SelectExercise, type CreateExerciseContext } from '.'

const chest: ExerciseCategory = { id: 'chest', code: 'chest', name: 'Грудь' }
const cardio: ExerciseCategory = { id: 'cardio', code: 'cardio', name: 'Кардио' }
const bench: Exercise = {
  id: 'bench', name: 'Жим штанги лёжа', categoryId: chest.id, type: 'strength', scope: 'preset',
  alternatives: ['Жим лёжа'], equipment: ['barbell'], movementType: 'multi_joint', favorite: false,
}
const running: Exercise = {
  id: 'running', name: 'Бег', categoryId: cardio.id, type: 'cardio', scope: 'preset',
  alternatives: [], equipment: [], favorite: false,
}

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
  }
})
afterEach(cleanup)

function setup(overrides: Partial<ExerciseApi> = {}) {
  let exercises = [bench, running]
  const api: ExerciseApi = {
    listCategories: vi.fn(async () => [chest, cardio]),
    listExercises: vi.fn<ExerciseApi['listExercises']>(async filters => exercises.filter(item =>
      (!filters.categoryId || item.categoryId === filters.categoryId) && (!filters.favoritesOnly || item.favorite))),
    getExerciseDetails: vi.fn(async () => { throw new Error('Unexpected exercise details request') }),
    listExerciseHistory: vi.fn(async () => ({ items: [] })),
    createExercise: vi.fn(async body => ({ ...body, id: 'personal', scope: 'personal', alternatives: body.alternatives ?? [], equipment: body.equipment ?? [], favorite: false })),
    setFavorite: vi.fn(async (id, favorite) => { exercises = exercises.map(item => item.id === id ? { ...item, favorite } : item) }),
    ...overrides,
  }
  const onSelect = vi.fn()
  const onClose = vi.fn()
  const renderCreate = vi.fn((_context: CreateExerciseContext, close: () => void) =>
    <button type="button" onClick={close}>Закрыть форму</button>)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><SelectExercise api={api} onSelect={onSelect} onClose={onClose} renderCreate={renderCreate} /></QueryClientProvider>)
  return { api, client, onSelect, onClose, renderCreate }
}

function picker() {
  return within(screen.getByRole('dialog', { name: 'Выбрать упражнение' }))
}

async function chooseCategory(name: string) {
  fireEvent.click(await picker().findByRole('button', { name }))
}

function back() {
  fireEvent.click(picker().getByRole('button', { name: 'Назад' }))
}

describe('exercise picker', () => {
  it('loads categories first and requests only the selected category without search and filters', async () => {
    const { api, onSelect, onClose } = setup()
    const categories = await picker().findByRole('list', { name: 'Категории упражнений' })
    expect(within(categories).getByRole('button', { name: 'Избранное' })).toBeTruthy()
    expect(document.activeElement).toBe(within(categories).getByRole('button', { name: 'Избранное' }))
    expect(within(categories).getByRole('button', { name: chest.name })).toBeTruthy()
    expect(within(categories).getByRole('button', { name: cardio.name })).toBeTruthy()
    expect(picker().queryByRole('searchbox')).toBeNull()
    expect(picker().queryByRole('button', { name: 'Фильтры' })).toBeNull()
    expect(api.listExercises).not.toHaveBeenCalled()

    await chooseCategory(chest.name)
    await picker().findByText(bench.name)
    expect(document.activeElement).toBe(picker().getByRole('heading', { name: chest.name }))
    expect(picker().queryByText(running.name)).toBeNull()
    expect(picker().queryByRole('searchbox')).toBeNull()
    expect(picker().queryByRole('button', { name: 'Фильтры' })).toBeNull()
    expect(api.listExercises).toHaveBeenCalledExactlyOnceWith({ categoryId: chest.id, q: undefined }, expect.any(AbortSignal))

    back()
    const chestButton = await picker().findByRole('button', { name: chest.name })
    await waitFor(() => expect(document.activeElement).toBe(chestButton))
    expect(picker().queryByText(bench.name)).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(api.listExercises).toHaveBeenCalledTimes(1)

    await chooseCategory(cardio.name)
    await picker().findByText(running.name)
    expect(picker().queryByText(bench.name)).toBeNull()
    expect(api.listExercises).toHaveBeenLastCalledWith({ categoryId: cardio.id, q: undefined }, expect.any(AbortSignal))
    fireEvent.click(picker().getByRole('button', { name: value => value.startsWith(running.name) }))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(running)
  })

  it('opens favorites separately and keeps star actions separate from selection', async () => {
    const { api, onSelect } = setup()
    await chooseCategory(chest.name)
    const star = await picker().findByRole('button', { name: `Избранное: ${bench.name}` })
    fireEvent.click(star)
    await waitFor(() => expect(star.getAttribute('aria-pressed')).toBe('true'))
    expect(onSelect).not.toHaveBeenCalled()
    back()

    await chooseCategory('Избранное')
    await picker().findByText(bench.name)
    expect(api.listExercises).toHaveBeenLastCalledWith({ favoritesOnly: true, q: undefined }, expect.any(AbortSignal))
    expect(picker().queryByText(running.name)).toBeNull()
    const favorite = picker().getByRole('button', { name: `Избранное: ${bench.name}` })
    favorite.focus()
    fireEvent.click(favorite)
    await waitFor(() => expect(picker().queryByText(bench.name)).toBeNull())
    expect(picker().queryByRole('button', { name: `Избранное: ${bench.name}` })).toBeNull()
    expect(picker().getByText('Нет избранных упражнений')).toBeTruthy()
    expect(document.activeElement).toBe(picker().getByRole('heading', { name: 'Избранное' }))
    expect(picker().getByRole('button', { name: 'Назад' })).toBeTruthy()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('announces a background refresh without hiding existing results', async () => {
    let completeRefresh!: (items: Exercise[]) => void
    const listExercises = vi.fn<ExerciseApi['listExercises']>()
      .mockResolvedValueOnce([bench])
      .mockImplementationOnce(() => new Promise(resolve => { completeRefresh = resolve }))
    const { client } = setup({ listExercises })
    await chooseCategory(chest.name)
    await screen.findByText(bench.name)
    await act(async () => { void client.invalidateQueries({ queryKey: exerciseQueryKey }) })
    await screen.findByText('Обновляем каталог…')
    expect(screen.getByText(bench.name)).toBeTruthy()
    await act(async () => { completeRefresh([bench]) })
    await waitFor(() => expect(screen.queryByText('Обновляем каталог…')).toBeNull())
  })

  it('returns to categories if the current category is removed, without loading the whole catalog', async () => {
    let categories: ExerciseCategory[] = [cardio]
    const listExercises = vi.fn<ExerciseApi['listExercises']>(async () => [])
    const { client } = setup({ listCategories: vi.fn(async () => categories), listExercises })
    await chooseCategory(cardio.name)
    await picker().findByText(/нет упражнений/i)
    expect(listExercises).toHaveBeenCalledTimes(1)
    categories = []
    await act(async () => { await client.invalidateQueries({ queryKey: categoryQueryKey }) })
    expect(await picker().findByText('Нет доступных категорий')).toBeTruthy()
    expect(picker().queryByRole('button', { name: 'Назад' })).toBeNull()
    expect(picker().getByRole('button', { name: 'Создать личное упражнение' })).toHaveProperty('disabled', true)
    expect(listExercises).toHaveBeenCalledTimes(1)
  })

  it('retries category loading without loading exercises', async () => {
    const listCategories = vi.fn<ExerciseApi['listCategories']>()
      .mockRejectedValueOnce(new Error('Network failure')).mockResolvedValueOnce([chest])
    const { api } = setup({ listCategories })
    const retry = await picker().findByRole('button', { name: 'Повторить' })
    fireEvent.click(retry)
    await picker().findByRole('button', { name: chest.name })
    expect(listCategories).toHaveBeenCalledTimes(2)
    expect(api.listExercises).not.toHaveBeenCalled()
  })

  it('does not display a previous category when a slow request finishes after navigating back', async () => {
    let completeChest!: (items: Exercise[]) => void
    const listExercises = vi.fn<ExerciseApi['listExercises']>(async filters =>
      filters.categoryId === chest.id ? new Promise(resolve => { completeChest = resolve }) : [running])
    setup({ listExercises })
    await chooseCategory(chest.name)
    await picker().findByText('Загружаем упражнения…')
    back()
    await chooseCategory(cardio.name)
    await picker().findByText(running.name)
    await act(async () => { completeChest([bench]) })
    expect(picker().queryByText(bench.name)).toBeNull()
    expect(picker().getByText(running.name)).toBeTruthy()
  })

  it('retries failed exercise loading in the selected category', async () => {
    const listExercises = vi.fn<ExerciseApi['listExercises']>()
      .mockRejectedValueOnce(new Error('Network failure')).mockResolvedValueOnce([bench])
    setup({ listExercises })
    await chooseCategory(chest.name)
    fireEvent.click(await picker().findByRole('button', { name: 'Повторить' }))
    expect(await picker().findByText(bench.name)).toBeTruthy()
    expect(listExercises).toHaveBeenCalledTimes(2)
    expect(listExercises.mock.calls.map(([filters]) => filters.categoryId)).toEqual([chest.id, chest.id])
  })

  it('preselects the open category when creating a personal exercise and keeps it on cancellation', async () => {
    const { renderCreate, onSelect } = setup()
    const create = await picker().findByRole('button', { name: 'Создать личное упражнение' })
    await waitFor(() => expect(create).toHaveProperty('disabled', false))
    fireEvent.click(create)
    expect(renderCreate).toHaveBeenLastCalledWith(expect.objectContaining({ initialCategoryId: undefined }), expect.any(Function))
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть форму' }))
    await chooseCategory(chest.name)
    await picker().findByText(bench.name)
    fireEvent.click(picker().getByRole('button', { name: 'Создать личное упражнение' }))
    expect(renderCreate).toHaveBeenLastCalledWith(expect.objectContaining({ initialCategoryId: chest.id }), expect.any(Function))
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть форму' }))
    await waitFor(() => expect(document.activeElement).toBe(picker().getByRole('button', { name: 'Создать личное упражнение' })))
    expect(picker().getByRole('heading', { name: chest.name })).toBeTruthy()
    expect(picker().getByText(bench.name)).toBeTruthy()
    expect(onSelect).not.toHaveBeenCalled()
  })
})

it('reads details and alternatives in a separate modal without changing the picker selection', async () => {
  const exercise: Exercise = { ...bench, id: '00000000-0000-0000-0000-000000000001' }
  const related: Exercise = { ...exercise, id: '00000000-0000-0000-0000-000000000002', name: 'Жим гантелей' }
  const { onSelect, onClose } = setup({
    listExercises: vi.fn(async () => [exercise]),
    getExerciseDetails: vi.fn(async id => id === exercise.id
      ? { exercise, category: chest, description: 'Описание первого упражнения', relatedExercises: [{ id: related.id, name: related.name }] }
      : { exercise: related, category: chest, description: 'Описание второго упражнения' }),
  })
  await chooseCategory(chest.name)
  const details = await picker().findByRole('button', { name: `Подробнее: ${exercise.name}` })
  details.focus()
  fireEvent.click(details)
  await screen.findByRole('dialog', { name: `Упражнение: ${exercise.name}` })
  await screen.findByText('Описание первого упражнения')
  fireEvent.click(screen.getByRole('button', { name: related.name }))
  await screen.findByText('Описание второго упражнения')
  expect(onSelect).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
  expect(onClose).not.toHaveBeenCalled()
  expect(onSelect).not.toHaveBeenCalled()
  expect(picker().getByRole('heading', { name: chest.name })).toBeTruthy()
  await waitFor(() => expect(document.activeElement).toBe(details))
  fireEvent.click(details)
  fireEvent.click(await screen.findByRole('button', { name: related.name }))
  fireEvent.click(await screen.findByRole('button', { name: 'Добавить в тренировку' }))
  expect(onSelect).toHaveBeenCalledWith(related)
})
