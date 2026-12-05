import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../../shared/api'
import { FavoriteButton } from './catalog'
import { exerciseQueryKey, useExercises, type ExerciseApi } from './model'

const item: Exercise = {
  id: 'bench', name: 'Жим лёжа', categoryId: 'chest', type: 'strength', scope: 'preset',
  alternatives: [], equipment: ['barbell'], favorite: false,
}
const oldFavorite: Exercise = { ...item, id: 'other', name: 'Другой жим', favorite: true }

afterEach(cleanup)

function ActiveFavorites({ api }: { api: ExerciseApi }) {
  const favorites = useExercises(api, { favoritesOnly: true })
  return <div>{favorites.isError ? 'Ошибка чтения' : 'Избранное загружено'}: {favorites.data?.length ?? 'нет данных'}</div>
}

function ActiveCatalog({ api }: { api: ExerciseApi }) {
  const catalog = useExercises(api, {})
  const exercise = catalog.data?.[0]
  return exercise ? <FavoriteButton api={api} item={exercise} /> : null
}

describe('favorite query cache', () => {
  it('does not display incomplete active or inactive favorites results after a successful add and failed refresh', async () => {
    let added = false
    const api: ExerciseApi = {
      listCategories: vi.fn(async () => []),
      listExercises: vi.fn(async filters => {
        if (added) throw new Error('Failed GET')
        return filters.favoritesOnly ? [oldFavorite] : [item]
      }),
      getExerciseDetails: vi.fn(async () => { throw new Error('Unexpected exercise details request') }),
      listExerciseHistory: vi.fn(async () => ({ items: [] })),
      createExercise: vi.fn(async body => ({ ...body, id: 'personal', scope: 'personal', alternatives: [], equipment: [], favorite: false })),
      setFavorite: vi.fn(async () => { added = true }),
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const activeKey = [...exerciseQueryKey, { favoritesOnly: true }]
    const inactiveKey = [...exerciseQueryKey, { favoritesOnly: true, categoryId: 'chest' }]
    client.setQueryData(inactiveKey, [oldFavorite])

    render(<QueryClientProvider client={client}>
      <ActiveFavorites api={api} />
      <ActiveCatalog api={api} />
    </QueryClientProvider>)
    await screen.findByText('Избранное загружено: 1')
    const favorite = await screen.findByRole('button', { name: 'Избранное: Жим лёжа' })
    fireEvent.click(favorite)
    await screen.findByText('Ошибка чтения: нет данных')
    expect(api.setFavorite).toHaveBeenCalledWith(item.id, true)
    expect(client.getQueryData(activeKey)).toBeUndefined()
    expect(client.getQueryData(inactiveKey)).toBeUndefined()
    await waitFor(() => expect(favorite.getAttribute('aria-pressed')).toBe('true'))
    expect(screen.queryByText('Не удалось изменить избранное. Повторите попытку.')).toBeNull()
  })
})
