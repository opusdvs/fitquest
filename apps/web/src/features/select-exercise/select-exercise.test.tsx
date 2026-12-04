import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { categoryQueryKey, type ExerciseApi } from '../../entities/exercise'
import type { ExerciseCategory } from '../../shared/api'
import { SelectExercise } from '.'

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
  }
})
afterEach(cleanup)

describe('exercise picker', () => {
  it('resets a removed category on fresh data and shows explicit empty categories', async () => {
    let categories: ExerciseCategory[] = [{ id: 'cat', code: 'cat', name: 'Кардио' }]
    const api: ExerciseApi = {
      listCategories: vi.fn(async () => categories),
      listExercises: vi.fn(async () => []),
      listExerciseHistory: vi.fn(async () => ({ items: [] })),
      createExercise: vi.fn(async body => ({ ...body, id: 'personal', scope: 'personal' })),
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><SelectExercise api={api} onSelect={vi.fn()} onClose={vi.fn()} renderCreate={() => null} /></QueryClientProvider>)
    await screen.findByRole('option', { name: 'Кардио' })
    await screen.findByText('Нет упражнений')
    const filter = screen.getByLabelText('Категория') as HTMLSelectElement
    fireEvent.change(filter, { target: { value: 'cat' } })
    await screen.findByText('В этой категории нет упражнений')
    expect(filter.value).toBe('cat')
    categories = []
    await act(async () => { await client.invalidateQueries({ queryKey: categoryQueryKey }) })
    await waitFor(() => expect(filter.value).toBe(''))
    expect(await screen.findByText('Нет доступных категорий')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Создать личное упражнение' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
