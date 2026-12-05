import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { categoryQueryKey, exerciseQueryKey, type ExerciseApi } from '../../entities/exercise'
import type { Exercise, ExerciseCategory } from '../../shared/api'
import { SelectExercise } from '.'

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
  }
})
afterEach(cleanup)

describe('exercise picker', () => {
  it('combines search with favorites and keeps selection separate from the favorite action', async () => {
    let exercise: Exercise = {
      id: 'bench', name: 'Жим штанги лёжа', categoryId: 'chest', type: 'strength', scope: 'preset',
      alternatives: ['Жим лёжа'], equipment: ['barbell'], movementType: 'multi_joint', favorite: false,
    }
    const api: ExerciseApi = {
      listCategories: vi.fn(async () => [{ id: 'chest', code: 'chest', name: 'Грудь' }]),
      listExercises: vi.fn(async filters => !filters.favoritesOnly || exercise.favorite ? [exercise] : []),
      listExerciseHistory: vi.fn(async () => ({ items: [] })),
      createExercise: vi.fn(async body => ({ ...body, id: 'personal', scope: 'personal', alternatives: [], equipment: [], favorite: false })),
      setFavorite: vi.fn(async (_, favorite) => { exercise = { ...exercise, favorite } }),
    }
    const onSelect = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><SelectExercise api={api} onSelect={onSelect} onClose={vi.fn()} renderCreate={() => null} /></QueryClientProvider>)
    const star = await screen.findByRole('button', { name: `Избранное: ${exercise.name}` })
    fireEvent.click(star)
    await waitFor(() => expect(star.getAttribute('aria-pressed')).toBe('true'))
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск упражнений' }), { target: { value: 'Жим лёжа' } })
    fireEvent.click(screen.getByRole('button', { name: 'Избранное' }))
    await waitFor(() => expect(api.listExercises).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'Жим лёжа', favoritesOnly: true }), expect.any(AbortSignal),
    ))
    fireEvent.click(await screen.findByRole('button', { name: value => value.startsWith(exercise.name) }))
    expect(onSelect).toHaveBeenCalledWith(exercise)
  })

  it('announces a background refresh without hiding existing results', async () => {
    const exercise: Exercise = {
      id: 'bench', name: 'Жим лёжа', categoryId: 'chest', type: 'strength', scope: 'preset',
      alternatives: [], equipment: ['barbell'], favorite: false,
    }
    let completeRefresh!: (items: Exercise[]) => void
    const listExercises = vi.fn<ExerciseApi['listExercises']>()
      .mockResolvedValueOnce([exercise])
      .mockImplementationOnce(() => new Promise(resolve => { completeRefresh = resolve }))
    const api: ExerciseApi = {
      listCategories: vi.fn(async () => [{ id: 'chest', code: 'chest', name: 'Грудь' }]),
      listExercises,
      listExerciseHistory: vi.fn(async () => ({ items: [] })),
      createExercise: vi.fn(async body => ({ ...body, id: 'personal', scope: 'personal', alternatives: [], equipment: [], favorite: false })),
      setFavorite: vi.fn(async () => undefined),
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><SelectExercise api={api} onSelect={vi.fn()} onClose={vi.fn()} renderCreate={() => null} /></QueryClientProvider>)
    await screen.findByText(exercise.name)
    await act(async () => { void client.invalidateQueries({ queryKey: exerciseQueryKey }) })
    await screen.findByText('Обновляем каталог…')
    expect(screen.getByText(exercise.name)).toBeTruthy()
    await act(async () => { completeRefresh([exercise]) })
    await waitFor(() => expect(screen.queryByText('Обновляем каталог…')).toBeNull())
  })

  it('resets a removed category on fresh data and shows explicit empty categories', async () => {
    let categories: ExerciseCategory[] = [{ id: 'cat', code: 'cat', name: 'Кардио' }]
    const api: ExerciseApi = {
      listCategories: vi.fn(async () => categories),
      listExercises: vi.fn(async () => []),
      listExerciseHistory: vi.fn(async () => ({ items: [] })),
      createExercise: vi.fn(async body => ({ ...body, id: 'personal', scope: 'personal', alternatives: body.alternatives ?? [], equipment: body.equipment ?? [], favorite: false })),
      setFavorite: vi.fn(async () => undefined),
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><SelectExercise api={api} onSelect={vi.fn()} onClose={vi.fn()} renderCreate={() => null} /></QueryClientProvider>)
    await screen.findByRole('button', { name: 'Фильтры' })
    fireEvent.click(screen.getByRole('button', { name: 'Фильтры' }))
    await screen.findByRole('option', { name: 'Кардио' })
    await screen.findByText('Нет упражнений')
    const filter = screen.getByLabelText('Категория') as HTMLSelectElement
    fireEvent.change(filter, { target: { value: 'cat' } })
    await screen.findByText('По вашему запросу ничего не найдено')
    expect(filter.value).toBe('cat')
    categories = []
    await act(async () => { await client.invalidateQueries({ queryKey: categoryQueryKey }) })
    await waitFor(() => expect(filter.value).toBe(''))
    expect(await screen.findByText('Нет доступных категорий')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Создать личное упражнение' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
