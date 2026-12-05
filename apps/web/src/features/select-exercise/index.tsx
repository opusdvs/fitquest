import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ExerciseFiltersPanel, FavoriteButton, exerciseMetadata, hasExerciseFilters,
  useExerciseCategories, useExercises, type ExerciseApi,
} from '../../entities/exercise'
import type { Exercise, ExerciseCategory, ExerciseFilters } from '../../shared/api'
import { Button, ContentState, Dialog, ListRow } from '../../shared/ui'
import './styles.css'

export type CreateExerciseContext = {
  categories: ExerciseCategory[]
  initialCategoryId?: string
  categoriesFetching: boolean
  categoriesError: boolean
  retryCategories: () => void
}

export function SelectExercise({ api, onSelect, onClose, renderCreate }: {
  api: ExerciseApi
  onSelect: (exercise: Exercise) => void
  onClose: () => void
  renderCreate: (context: CreateExerciseContext, close: () => void) => ReactNode
}) {
  const [filters, setFilters] = useState<ExerciseFilters>({})
  const [create, setCreate] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const categories = useExerciseCategories(api)
  const items = categories.data ?? []
  const validCategory = filters.categoryId && items.some(item => item.id === filters.categoryId) ? filters.categoryId : undefined
  const exercises = useExercises(api, { ...filters, categoryId: validCategory })
  useEffect(() => {
    if (filters.categoryId && categories.isSuccess && !categories.isFetching && !validCategory) {
      setFilters(previous => ({ ...previous, categoryId: undefined }))
    }
  }, [filters.categoryId, categories.isSuccess, categories.isFetching, validCategory])
  const loading = categories.isPending || exercises.isPending
  const error = categories.isError || exercises.isError
  const hasData = categories.data !== undefined && exercises.data !== undefined
  const refreshing = !loading && (categories.isFetching || exercises.isFetching)
  const retry = () => {
    searchRef.current?.focus()
    if (categories.isError) void categories.refetch()
    if (exercises.isError) void exercises.refetch()
  }
  const titles = new Map(items.map(category => [category.id, category.name]))

  return (
    <>
      <div className="workout-picker">
        <Dialog open title="Выбрать упражнение" layout="wide" onClose={onClose} initialFocusRef={searchRef}>
          <ExerciseFiltersPanel filters={{ ...filters, categoryId: validCategory }} onChange={setFilters} categories={items}
            disabled={categories.isPending || categories.isError} searchRef={searchRef} onSearchEscape={onClose} />
          <div className="workout-picker__actions">
            <Button tone="secondary" disabled={!items.length || categories.isError || categories.isFetching} onClick={() => setCreate(true)}>Создать личное упражнение</Button>
            <Button tone="text" onClick={onClose}>Отмена</Button>
          </div>
          {loading && <ContentState state="loading" title="Загружаем упражнения…" />}
          {error && <ContentState state={hasData ? 'refresh-error' : 'error'} title="Не удалось загрузить каталог" action={<Button tone="secondary" onClick={retry}>Повторить</Button>} />}
          {refreshing && <p role="status">Обновляем каталог…</p>}
          {!loading && !error && items.length === 0 && <ContentState state="empty" title="Нет доступных категорий" message="Без категории создать упражнение не получится." />}
          {!loading && !error && items.length > 0 && exercises.data?.length === 0 &&
            <ContentState state="empty" title={hasExerciseFilters(filters) ? 'По вашему запросу ничего не найдено' : 'Нет упражнений'}
              message={hasExerciseFilters(filters) ? 'Измените запрос или сбросьте фильтры.' : 'Создайте личное упражнение.'} />}
          {hasData && <p role="status">Найдено: {exercises.data?.length}</p>}
          {exercises.data && exercises.data.length > 0 && <ul className="workout-picker__list" aria-label="Доступные упражнения">
            {exercises.data.map(item => <li className="exercise-result-row" key={item.id}>
              <ListRow variant="button" title={item.name} metadata={exerciseMetadata(item, titles.get(item.categoryId))} onClick={() => onSelect(item)} />
              <FavoriteButton api={api} item={item} onRemoved={filters.favoritesOnly ? () => searchRef.current?.focus() : undefined} />
            </li>)}
          </ul>}
        </Dialog>
      </div>
      {create && renderCreate({
        categories: items, initialCategoryId: validCategory,
        categoriesFetching: categories.isFetching, categoriesError: categories.isError,
        retryCategories: () => void categories.refetch(),
      }, () => setCreate(false))}
    </>
  )
}
