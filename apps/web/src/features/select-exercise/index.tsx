import { useEffect, useRef, useState, type ReactNode } from 'react'
import { exerciseScopeLabels, exerciseTypeLabels, useExerciseCategories, useExercises, type ExerciseApi } from '../../entities/exercise'
import type { Exercise, ExerciseCategory } from '../../shared/api'
import { Button, ContentState, Dialog, ListRow, Select } from '../../shared/ui'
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
  const [category, setCategory] = useState<string>()
  const [create, setCreate] = useState(false)
  const categoryRef = useRef<HTMLSelectElement>(null)
  const categories = useExerciseCategories(api)
  const items = categories.data ?? []
  const validCategory = category && items.some(item => item.id === category) ? category : undefined
  const exercises = useExercises(api, validCategory)
  useEffect(() => {
    if (category && categories.isSuccess && !categories.isFetching && !validCategory) setCategory(undefined)
  }, [category, categories.isSuccess, categories.isFetching, validCategory])
  const loading = categories.isPending || exercises.isPending
  const error = categories.isError || exercises.isError
  const retry = () => {
    if (categories.isError) void categories.refetch()
    if (exercises.isError) void exercises.refetch()
  }

  return (
    <>
      <div className="workout-picker">
        <Dialog open title="Выбрать упражнение" layout="wide" onClose={onClose} initialFocusRef={categoryRef}>
          <Select ref={categoryRef} label="Категория" value={validCategory ?? ''} onChange={event => setCategory(event.target.value || undefined)} disabled={categories.isPending || categories.isError}>
            <option value="">Все категории</option>
            {items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
          {loading && <ContentState state="loading" title="Загружаем упражнения…" />}
          {error && <ContentState state="error" title="Не удалось загрузить каталог" action={<Button tone="secondary" onClick={retry}>Повторить</Button>} />}
          {!loading && !error && items.length === 0 && <ContentState state="empty" title="Нет доступных категорий" message="Создание упражнения требует доступной категории." />}
          {!loading && !error && items.length > 0 && exercises.data?.length === 0 && <ContentState state="empty" title={validCategory ? 'В этой категории нет упражнений' : 'Нет упражнений'} action={validCategory && <Button tone="secondary" onClick={() => setCategory(undefined)}>Сбросить фильтр</Button>} />}
          <ul className="workout-picker__list" aria-label="Доступные упражнения">
            {exercises.data?.map(item => <li key={item.id}><ListRow variant="button" title={item.name} metadata={[items.find(category => category.id === item.categoryId)?.name, exerciseTypeLabels[item.type], exerciseScopeLabels[item.scope]].filter(Boolean).join(' · ')} onClick={() => onSelect(item)} /></li>)}
          </ul>
          <Button tone="secondary" disabled={!items.length || categories.isError || categories.isFetching} onClick={() => setCreate(true)}>Создать личное упражнение</Button>
          <Button tone="text" onClick={onClose}>Отмена</Button>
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
