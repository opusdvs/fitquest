import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { exerciseScopeLabels, exerciseTypeLabels, useExerciseCategories, useExercises, type ExerciseApi } from '../../entities/exercise'
import { CreateExerciseDialog } from '../../features/create-exercise'
import type { Exercise, ExerciseCategory } from '../../shared/api'
import { Button, ContentState, ListRow, Notice, TableHeader, TableRow } from '../../shared/ui'
import './styles.css'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function ExercisesPage({ api }: { api: ExerciseApi }) {
  const [params, setParams] = useSearchParams()
  const rawCategory = params.get('categoryId')
  const categoryId = rawCategory && uuidPattern.test(rawCategory) ? rawCategory.toLowerCase() : undefined
  const categoriesQuery = useExerciseCategories(api)
  const exercisesQuery = useExercises(api, categoryId)
  const categories = categoriesQuery.data ?? []
  const exercises = exercisesQuery.data ?? []
  const [dialogOpen, setDialogOpen] = useState(false)
  const [created, setCreated] = useState<Exercise>()
  const createRef = useRef<HTMLButtonElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (rawCategory !== null && !categoryId) {
      setParams(previous => {
        const next = new URLSearchParams(previous)
        next.delete('categoryId')
        return next
      }, { replace: true })
    }
  }, [rawCategory, categoryId, setParams])

  function selectCategory(id?: string) {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      if (id) next.set('categoryId', id)
      else next.delete('categoryId')
      return next
    })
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

  function retry() {
    if (categoriesQuery.isError) void categoriesQuery.refetch()
    if (exercisesQuery.isError) void exercisesQuery.refetch()
  }

  return (
    <section className="exercise-catalog">
      <div className="exercise-catalog-header">
        <h1 ref={headingRef} tabIndex={-1}>Упражнения</h1>
        <Button ref={createRef} disabled={!categories.length || categoriesQuery.isError || categoriesQuery.isPending}
          onClick={() => { setCreated(undefined); setDialogOpen(true) }}>Создать личное упражнение</Button>
      </div>
      {created && (
        <Notice tone="success">
          Упражнение добавлено.{categoryId && created.categoryId !== categoryId && ` Найдите его в категории «${categories.find(category => category.id === created.categoryId)?.name ?? 'Все категории'}».`}
        </Notice>
      )}
      {categoriesQuery.data && categories.length > 0 && (
        <fieldset className="exercise-catalog-filter">
          <legend>Категории</legend>
          <div className="exercise-catalog-categories">
            <Button tone={!categoryId ? 'primary' : 'secondary'} aria-pressed={!categoryId}
              onClick={() => selectCategory()}>Все категории</Button>
            {categories.map(category => (
              <Button key={category.id} tone={category.id === categoryId ? 'primary' : 'secondary'}
                aria-pressed={category.id === categoryId} onClick={() => selectCategory(category.id)}>{category.name}</Button>
            ))}
          </div>
        </fieldset>
      )}
      {loading && <ContentState state="loading" title="Загружаем упражнения…" />}
      {readingError && <ContentState state={hasData ? 'refresh-error' : 'error'} title="Не удалось загрузить каталог"
        message="Попробуйте ещё раз." action={<Button tone="secondary" onClick={retry}>Повторить</Button>} />}
      {refreshing && <p role="status" className="exercise-catalog-status">Обновляем каталог…</p>}
      {hasData && !readingError && categories.length === 0 && (
        <ContentState state="empty" title="Нет доступных категорий" message="Создание упражнения требует доступной категории." />
      )}
      {hasData && !readingError && categories.length > 0 && exercises.length === 0 && (
        <ContentState state="empty" title={categoryId ? 'В этой категории нет упражнений' : 'Нет упражнений'}
          message={categoryId ? 'Выберите другую категорию или сбросьте фильтр.' : 'Создайте личное упражнение.'}
          action={categoryId && <Button tone="secondary" onClick={() => selectCategory()}>Сбросить фильтр</Button>} />
      )}
      {hasData && exercises.length > 0 && <ExerciseList exercises={exercises} categories={categories} />}
      {dialogOpen && <CreateExerciseDialog api={api} categories={categories}
        initialCategoryId={categories.some(category => category.id === categoryId) ? categoryId : undefined}
        categoriesFetching={categoriesQuery.isFetching} categoriesError={categoriesQuery.isError}
        retryCategories={() => void categoriesQuery.refetch()}
        onClose={closeDialog} onCreated={exercise => { setCreated(exercise); closeDialog() }} />}
    </section>
  )
}

function ExerciseList({ exercises, categories }: { exercises: Exercise[]; categories: ExerciseCategory[] }) {
  const titles = new Map(categories.map(category => [category.id, category.name]))
  return (
    <>
      <ul className="exercise-catalog-list" aria-label="Упражнения">
        {exercises.map(exercise => (
          <li key={exercise.id}>
            <ListRow title={exercise.name} metadata={[
              titles.get(exercise.categoryId) ?? 'Неизвестная категория',
              exerciseTypeLabels[exercise.type], exerciseScopeLabels[exercise.scope],
            ].join(' · ')} />
          </li>
        ))}
      </ul>
      <table className="exercise-catalog-table" aria-label="Упражнения">
        <colgroup><col /><col className="exercise-catalog-category-col" /><col className="exercise-catalog-type-col" /><col className="exercise-catalog-scope-col" /></colgroup>
        <thead>
          <tr><TableHeader>Упражнение</TableHeader><TableHeader>Категория</TableHeader><TableHeader>Тип</TableHeader><TableHeader>Каталог</TableHeader></tr>
        </thead>
        <tbody>
          {exercises.map(exercise => (
            <TableRow key={exercise.id}>
              <td>{exercise.name}</td><td>{titles.get(exercise.categoryId) ?? 'Неизвестная категория'}</td>
              <td>{exerciseTypeLabels[exercise.type]}</td><td>{exerciseScopeLabels[exercise.scope]}</td>
            </TableRow>
          ))}
        </tbody>
      </table>
    </>
  )
}
