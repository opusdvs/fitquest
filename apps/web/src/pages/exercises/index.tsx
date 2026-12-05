import { useQueryClient } from '@tanstack/react-query'
import { type MouseEvent, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  ExerciseFiltersPanel, ExerciseThumbnail, FavoriteButton, exerciseCatalogViewQueryKey, exerciseEquipmentLabels, exerciseMetadata, exerciseMovementLabels,
  exerciseTypeLabels, hasExerciseFilters, useExerciseCategories, useExercises, type ExerciseApi, type ExerciseCatalogView,
} from '../../entities/exercise'
import { CreateExerciseDialog } from '../../features/create-exercise'
import type { Exercise, ExerciseCategory, ExerciseFilters } from '../../shared/api'
import { Button, ContentState, ListRow, Notice } from '../../shared/ui'
import './styles.css'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function validValue<T extends string>(value: string | null, labels: Record<T, string>): T | undefined {
  return value && Object.hasOwn(labels, value) ? value as T : undefined
}

function readFilters(params: URLSearchParams): ExerciseFilters {
  const category = params.get('categoryId')
  const type = validValue(params.get('type'), exerciseTypeLabels)
  return {
    q: Array.from(params.get('q')?.replaceAll('\0', '') ?? '').slice(0, 120).join('') || undefined,
    categoryId: category && uuidPattern.test(category) ? category.toLowerCase() : undefined,
    equipment: validValue(params.get('equipment'), exerciseEquipmentLabels),
    type,
    movementType: type === 'cardio' ? undefined : validValue(params.get('movementType'), exerciseMovementLabels),
    favoritesOnly: params.get('favoritesOnly') === 'true' ? true : undefined,
  }
}

function filterParams(filters: ExerciseFilters) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== false && value !== '') params.set(key, String(value))
  }
  return params
}

export function ExercisesPage({ api }: { api: ExerciseApi }) {
  const [params, setParams] = useSearchParams()
  const client = useQueryClient()
  const navigate = useNavigate()
  const filters = readFilters(params)
  const canonicalParams = filterParams(filters).toString()
  const rawParams = params.toString()
  const categoriesQuery = useExerciseCategories(api)
  const exercisesQuery = useExercises(api, filters)
  const categories = categoriesQuery.data ?? []
  const exercises = exercisesQuery.data ?? []
  const [dialogOpen, setDialogOpen] = useState(false)
  const [created, setCreated] = useState<Exercise>()
  const createRef = useRef<HTMLButtonElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (rawParams !== canonicalParams) setParams(canonicalParams, { replace: true })
  }, [rawParams, canonicalParams, setParams])

  const view = useRef(client.getQueryData<ExerciseCatalogView>(exerciseCatalogViewQueryKey))
  useEffect(() => {
    if (!view.current) return
    if (view.current.search !== (canonicalParams ? `?${canonicalParams}` : '')) {
      view.current = undefined
      client.removeQueries({ queryKey: exerciseCatalogViewQueryKey })
      return
    }
    if ((!exercisesQuery.data && !exercisesQuery.isError) || exercisesQuery.isFetching) return
    const position = view.current
    const frame = requestAnimationFrame(() => {
      const row = document.getElementById(`catalog-exercise-${position.selected}`)
      if (row) {
        row.focus({ preventScroll: true })
        window.scrollTo(0, position.scroll)
        row.scrollIntoView?.({ block: 'nearest' })
      } else {
        const search = searchRef.current
        if (search && !search.disabled) search.focus()
        else headingRef.current?.focus()
      }
      view.current = undefined
      client.removeQueries({ queryKey: exerciseCatalogViewQueryKey })
    })
    return () => cancelAnimationFrame(frame)
  }, [client, canonicalParams, exercisesQuery.data, exercisesQuery.isError, exercisesQuery.isFetching])

  function openDetails(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return
    event.preventDefault()
    const search = canonicalParams ? `?${canonicalParams}` : ''
    client.setQueryData(exerciseCatalogViewQueryKey, { search, scroll: window.scrollY, selected: id } satisfies ExerciseCatalogView)
    void navigate(`/exercises/${id}`, { state: { catalogFrom: `/exercises${search}` } })
  }

  function selectFilters(next: ExerciseFilters) {
    const nextParams = filterParams(next)
    const prevWithoutSearch = filterParams(filters)
    const nextWithoutSearch = filterParams(next)
    prevWithoutSearch.delete('q')
    nextWithoutSearch.delete('q')
    const onlySearchChanged = prevWithoutSearch.toString() === nextWithoutSearch.toString()
    // Commit URL filters before a subsequent input event can reuse the previous selection.
    setParams(nextParams, { replace: onlySearchChanged, flushSync: true })
  }

  function closeDialog() {
    setDialogOpen(false)
    // Native dialog restores focus on close. Explicit fallback for the invoking control.
    requestAnimationFrame(() => {
      const opener = createRef.current
      if (opener && !opener.disabled) opener.focus()
      else headingRef.current?.focus()
    })
  }

  const loading = categoriesQuery.isPending || exercisesQuery.isPending
  const readingError = categoriesQuery.isError || exercisesQuery.isError
  const hasData = categoriesQuery.data !== undefined && exercisesQuery.data !== undefined
  const refreshing = !loading && (categoriesQuery.isFetching || exercisesQuery.isFetching)
  const filtered = hasExerciseFilters(filters)
  const reset = () => { selectFilters({}); searchRef.current?.focus() }

  function retry() {
    headingRef.current?.focus()
    if (categoriesQuery.isError) void categoriesQuery.refetch()
    if (exercisesQuery.isError) void exercisesQuery.refetch()
  }

  return (
    <section className="exercise-catalog">
      <div className="exercise-catalog-header">
        <h1 className="fq-visually-hidden" ref={headingRef} tabIndex={-1}>Упражнения</h1>
        <Button ref={createRef} disabled={!categories.length || categoriesQuery.isError || categoriesQuery.isPending}
          onClick={() => { setCreated(undefined); setDialogOpen(true) }}>Создать личное упражнение</Button>
      </div>
      {created && (
        <Notice tone="success">
          Упражнение добавлено.
          {filters.categoryId && created.categoryId !== filters.categoryId
            ? ` Найдите его в категории «${categories.find(category => category.id === created.categoryId)?.name ?? 'Все категории'}».`
            : filtered && hasData && !refreshing && !readingError && !exercises.some(item => item.id === created.id)
              ? ' Сбросьте фильтры, чтобы увидеть его.' : ''}
        </Notice>
      )}
      <ExerciseFiltersPanel filters={filters} categories={categories} searchRef={searchRef}
        disabled={categoriesQuery.isPending || categoriesQuery.isError} onChange={selectFilters} />
      {loading && <ContentState state="loading" title="Загружаем упражнения…" />}
      {readingError && <ContentState state={hasData ? 'refresh-error' : 'error'} title="Не удалось загрузить каталог"
        message="Попробуйте ещё раз." action={<Button tone="secondary" onClick={retry}>Повторить</Button>} />}
      {refreshing && <p role="status" className="exercise-catalog-status">Обновляем каталог…</p>}
      {hasData && !readingError && categories.length === 0 && (
        <ContentState state="empty" title="Нет доступных категорий" message="Без категории создать упражнение не получится." />
      )}
      {hasData && !readingError && categories.length > 0 && exercises.length === 0 && (
        <ContentState state="empty" title={filtered ? 'По вашему запросу ничего не найдено' : 'Нет упражнений'}
          message={filtered ? 'Измените запрос или сбросьте фильтры.' : 'Создайте личное упражнение.'} />
      )}
      <p className="fq-visually-hidden" role="status">
        {hasData && !refreshing && !readingError ? `Результаты: ${exercises.length}` : ''}
      </p>
      {hasData && exercises.length > 0 && <ExerciseList api={api} exercises={exercises} categories={categories} onOpen={openDetails}
        onFavoriteRemoved={filters.favoritesOnly ? () => searchRef.current?.focus() : undefined} />}
      {dialogOpen && <CreateExerciseDialog api={api} categories={categories}
        initialCategoryId={categories.some(category => category.id === filters.categoryId) ? filters.categoryId : undefined}
        categoriesFetching={categoriesQuery.isFetching} categoriesError={categoriesQuery.isError}
        retryCategories={() => void categoriesQuery.refetch()}
        onClose={closeDialog} onCreated={exercise => { setCreated(exercise); closeDialog() }} />}
      {filtered && hasData && exercises.length === 0 && !readingError &&
        <Button tone="text" onClick={reset} className="exercise-catalog-empty-reset">Показать все упражнения</Button>}
    </section>
  )
}

function ExerciseList({ api, exercises, categories, onOpen, onFavoriteRemoved }: {
  api: ExerciseApi
  exercises: Exercise[]
  categories: ExerciseCategory[]
  onOpen: (event: MouseEvent<HTMLAnchorElement>, id: string) => void
  onFavoriteRemoved?: () => void
}) {
  const titles = new Map(categories.map(category => [category.id, category.name]))
  return (
    <ul className="exercise-catalog-list" aria-label="Упражнения">
      {exercises.map(exercise => (
        <li className="exercise-result-row" key={exercise.id}>
          <ListRow variant="link" id={`catalog-exercise-${exercise.id}`} href={`/exercises/${exercise.id}`} title={exercise.name}
            leading={<ExerciseThumbnail exerciseId={exercise.id} />} metadata={exerciseMetadata(exercise, titles.get(exercise.categoryId))} onClick={event => onOpen(event, exercise.id)} />
          <FavoriteButton api={api} item={exercise} onRemoved={onFavoriteRemoved} />
        </li>
      ))}
    </ul>
  )
}

export { ExerciseDetailsPage } from './details-page'
