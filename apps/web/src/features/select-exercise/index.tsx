import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ExerciseDetailsDialog, ExerciseThumbnail, FavoriteButton, exerciseMetadata,
  useExerciseCategories, useExercises, type ExerciseApi,
} from '../../entities/exercise'
import type { Exercise, ExerciseCategory } from '../../shared/api'
import { Button, ContentState, Dialog, Icon, IconButton, ListRow } from '../../shared/ui'
import './styles.css'

export type CreateExerciseContext = {
  categories: ExerciseCategory[]
  initialCategoryId?: string
  categoriesFetching: boolean
  categoriesError: boolean
  retryCategories: () => void
}

type PickerSection = { categoryId: string } | { favoritesOnly: true }

const categoryOrder = new Map([
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'quadriceps', 'glutes',
  'hamstrings', 'calves', 'abs', 'forearms', 'adductors', 'cardio',
].map((code, index) => [code, index]))

function fitCategoryColumns(list: HTMLUListElement) {
  if (!window.matchMedia('(width < 1024px)').matches) return
  const scrollTop = list.scrollTop
  // Measure the natural one-column height before stretching the rows.
  list.dataset.columns = 'measure'
  const fits = list.scrollHeight <= list.clientHeight + 1
  list.dataset.columns = fits ? '1' : '2'
  list.scrollTop = scrollTop
}

export function SelectExercise({ api, onSelect, onClose, renderCreate, timeZone = 'UTC', selectLabel }: {
  api: ExerciseApi
  timeZone?: string
  selectLabel?: string
  onSelect: (exercise: Exercise) => void
  onClose: () => void
  renderCreate: (context: CreateExerciseContext, close: () => void) => ReactNode
}) {
  const [section, setSection] = useState<PickerSection>()
  const [create, setCreate] = useState(false)
  const [details, setDetails] = useState<Exercise>()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const categoryListRef = useRef<HTMLUListElement>(null)
  const firstCategoryRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const waitingForCategories = useRef(false)
  const returnCategory = useRef<string | undefined>(undefined)
  const detailsOpener = useRef<HTMLButtonElement | null>(null)
  const createOpener = useRef<HTMLButtonElement>(null)
  const categories = useExerciseCategories(api)
  const items = categories.data ?? []
  const orderedCategories = [...items].sort((a, b) =>
    (categoryOrder.get(a.code) ?? categoryOrder.size) - (categoryOrder.get(b.code) ?? categoryOrder.size))
  const categoryId = section && 'categoryId' in section ? section.categoryId : undefined
  const category = items.find(item => item.id === categoryId)
  const favorites = Boolean(section && 'favoritesOnly' in section)
  const showExercises = Boolean(category || favorites)
  const exercises = useExercises(api, section ?? {}, showExercises)

  useEffect(() => {
    if (categoryId && categories.isSuccess && !categories.isFetching && !category) {
      setSection(undefined)
    }
  }, [categoryId, categories.isSuccess, categories.isFetching, category])

  useLayoutEffect(() => {
    const list = categoryListRef.current
    if (showExercises || !categories.data?.length || !list || typeof ResizeObserver === 'undefined') return
    fitCategoryColumns(list)
    const observer = new ResizeObserver(() => fitCategoryColumns(list))
    observer.observe(list)
    return () => observer.disconnect()
  }, [showExercises, categories.data])

  useLayoutEffect(() => {
    const key = returnCategory.current
    returnCategory.current = undefined
    const opener = !showExercises && key
      ? Array.from(categoryListRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
        .find(button => button.dataset.category === key)
      : undefined
    const target = showExercises ? headingRef.current : opener ?? firstCategoryRef.current ?? cancelRef.current
    waitingForCategories.current = !showExercises && !firstCategoryRef.current
    target?.focus()
  }, [showExercises])

  useLayoutEffect(() => {
    if (!showExercises && waitingForCategories.current && items.length > 0) {
      waitingForCategories.current = false
      if (document.activeElement === cancelRef.current) firstCategoryRef.current?.focus()
    }
  }, [showExercises, items.length])

  function focusCurrentSection() {
    const target = showExercises ? headingRef.current : firstCategoryRef.current ?? cancelRef.current
    target?.focus()
  }

  function backToCategories() {
    returnCategory.current = favorites ? 'favorites' : categoryId
    setSection(undefined)
  }

  function closeDetails() {
    setDetails(undefined)
    requestAnimationFrame(() => {
      if (detailsOpener.current?.isConnected) detailsOpener.current.focus()
      else focusCurrentSection()
    })
  }

  function closeCreate() {
    setCreate(false)
    requestAnimationFrame(() => {
      if (createOpener.current && !createOpener.current.disabled) createOpener.current.focus()
      else focusCurrentSection()
    })
  }

  const loading = categories.isPending || (showExercises && exercises.isPending)
  const error = categories.isError || (showExercises && exercises.isError)
  const hasData = categories.data !== undefined && (!showExercises || exercises.data !== undefined)
  const refreshing = !loading && (categories.isFetching || (showExercises && exercises.isFetching))
  const retry = () => {
    focusCurrentSection()
    if (categories.isError) void categories.refetch()
    if (showExercises && exercises.isError) void exercises.refetch()
  }
  const titles = new Map(items.map(item => [item.id, item.name]))

  return (
    <>
      <div className="workout-picker">
        <Dialog open title="Выбрать упражнение" hideTitle layout="wide" onClose={onClose} initialFocusRef={cancelRef}>
          {showExercises ? <div className="workout-picker__header">
            <Button tone="text" onClick={backToCategories}><Icon name="chevron-left" size="small" />Назад</Button>
            <h3 ref={headingRef} tabIndex={-1} className="workout-picker__heading">
              {favorites ? 'Избранное' : category?.name}
            </h3>
          </div> : <h3 className="fq-visually-hidden">Категории упражнений</h3>}
          <div className="workout-picker__actions">
            <Button ref={createOpener} tone="secondary" disabled={!items.length || categories.isError || categories.isFetching}
              onClick={() => setCreate(true)}>Создать личное упражнение</Button>
            <Button ref={cancelRef} tone="text" onClick={onClose}>Отмена</Button>
          </div>
          {loading && <ContentState state="loading" title={showExercises ? 'Загружаем упражнения…' : 'Загружаем категории…'} />}
          {error && <ContentState state={hasData ? 'refresh-error' : 'error'} title="Не удалось загрузить каталог" action={<Button tone="secondary" onClick={retry}>Повторить</Button>} />}
          {refreshing && <p role="status">Обновляем каталог…</p>}
          {!showExercises && !loading && !error && items.length === 0 && <ContentState state="empty" title="Нет доступных категорий" message="Без категории создать упражнение не получится." />}
          {!showExercises && items.length > 0 && <ul ref={categoryListRef} className="workout-picker__list workout-picker__categories" aria-label="Категории упражнений">
            <li><ListRow ref={firstCategoryRef} variant="button" title="Избранное" leading={<Icon name="star-filled" />}
              data-category="favorites" onClick={() => setSection({ favoritesOnly: true })} /></li>
            {orderedCategories.map(item => <li key={item.id}><ListRow variant="button" title={item.name}
              data-category={item.id} onClick={() => setSection({ categoryId: item.id })} /></li>)}
          </ul>}
          {showExercises && !loading && !error && exercises.data?.length === 0 &&
            <ContentState state="empty" title={favorites ? 'Нет избранных упражнений' : 'Нет упражнений'}
              message={favorites ? 'Добавьте упражнения в избранное из любой категории.' : 'Выберите другую категорию или создайте личное упражнение.'} />}
          {showExercises && hasData && <p role="status">Найдено: {exercises.data?.length}</p>}
          {showExercises && exercises.data && exercises.data.length > 0 && <ul className="workout-picker__list" aria-label="Доступные упражнения">
            {exercises.data.map(item => <li className="exercise-result-row workout-picker__result" key={item.id}>
              <ListRow variant="button" title={item.name} leading={<ExerciseThumbnail exerciseId={item.id} />}
                metadata={exerciseMetadata(item, titles.get(item.categoryId))} onClick={() => onSelect(item)} />
              <IconButton label={`Подробнее: ${item.name}`} title="Подробнее" aria-haspopup="dialog" icon={<Icon name="info" />}
                onClick={event => { detailsOpener.current = event.currentTarget; setDetails(item) }} />
              <FavoriteButton api={api} item={item} onRemoved={favorites ? () => headingRef.current?.focus() : undefined} />
            </li>)}
          </ul>}
        </Dialog>
      </div>
      {details && <ExerciseDetailsDialog api={api} item={details} timeZone={timeZone} selectLabel={selectLabel}
        onClose={closeDetails} onSelect={item => { setDetails(undefined); onSelect(item) }} />}
      {create && renderCreate({
        categories: items, initialCategoryId: category?.id,
        categoriesFetching: categories.isFetching, categoriesError: categories.isError,
        retryCategories: () => void categories.refetch(),
      }, closeCreate)}
    </>
  )
}
