import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState, type RefObject } from 'react'
import type { Exercise, ExerciseCategory, ExerciseDetails, ExerciseFilters } from '../../shared/api'
import { Button, Icon, IconButton, Notice, Select, TextField } from '../../shared/ui'
import {
  exerciseDetailQueryKey, exerciseEquipmentLabels, exerciseMovementLabels, exerciseQueryKey, exerciseScopeLabels,
  exerciseTypeLabels, hasAdvancedExerciseFilters, hasExerciseFilters, type ExerciseApi,
} from './model'
import './catalog.css'

type FiltersProps = {
  filters: ExerciseFilters
  categories: ExerciseCategory[]
  disabled?: boolean
  searchRef?: RefObject<HTMLInputElement | null>
  onSearchEscape?: () => void
  onChange: (filters: ExerciseFilters) => void
}

export function ExerciseFiltersPanel({ filters, categories, disabled, searchRef, onSearchEscape, onChange }: FiltersProps) {
  const [expanded, setExpanded] = useState(() => hasAdvancedExerciseFilters(filters))
  const panelId = useId()
  const active = [filters.categoryId, filters.equipment, filters.type, filters.movementType].filter(Boolean).length
  const unknownCategory = filters.categoryId && !categories.some(category => category.id === filters.categoryId)

  return (
    <div className="exercise-filters">
      <TextField ref={searchRef} label="Поиск упражнений" hideLabel placeholder="Поиск упражнений" type="search" maxLength={120}
        value={filters.q ?? ''} onChange={event => onChange({ ...filters, q: event.target.value || undefined })}
        onKeyDown={event => {
          if (event.key === 'Escape' && onSearchEscape && !event.nativeEvent.isComposing) {
            event.preventDefault()
            onSearchEscape()
          }
        }} />
      <div className="exercise-filters__actions">
        <Button tone="secondary" aria-expanded={expanded} aria-controls={panelId}
          onClick={() => setExpanded(value => !value)}>
          Фильтры{active > 0 && <span aria-hidden="true"> · {active}</span>}
        </Button>
        <Button tone="secondary" aria-pressed={Boolean(filters.favoritesOnly)}
          onClick={() => onChange({ ...filters, favoritesOnly: filters.favoritesOnly ? undefined : true })}>
          <span className="exercise-filters__favorite-label"><Icon name={filters.favoritesOnly ? 'star-filled' : 'star'} size="small" />Избранное</span>
        </Button>
        {hasExerciseFilters(filters) && <Button tone="text" onClick={() => { onChange({}); searchRef?.current?.focus() }}>Сбросить фильтры</Button>}
      </div>
      <div id={panelId} hidden={!expanded}>
        {expanded && <div className="exercise-filters__fields">
          <Select label="Категория" value={filters.categoryId ?? ''}
            onChange={event => onChange({ ...filters, categoryId: event.target.value || undefined })}
            disabled={disabled}>
            <option value="">Все категории</option>
            {unknownCategory && <option value={filters.categoryId}>Недоступная категория</option>}
            {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </Select>
          <Select label="Оборудование" value={filters.equipment ?? ''}
            onChange={event => onChange({ ...filters, equipment: (event.target.value || undefined) as ExerciseFilters['equipment'] })}>
            <option value="">Любое оборудование</option>
            {Object.entries(exerciseEquipmentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <Select label="Тип упражнения" value={filters.type ?? ''}
            onChange={event => {
              const type = (event.target.value || undefined) as ExerciseFilters['type']
              onChange({ ...filters, type, movementType: type === 'cardio' ? undefined : filters.movementType })
            }}>
            <option value="">Все типы</option>
            {Object.entries(exerciseTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <Select label="Характер упражнения" value={filters.movementType ?? ''} disabled={filters.type === 'cardio'}
            onChange={event => onChange({ ...filters, movementType: (event.target.value || undefined) as ExerciseFilters['movementType'] })}>
            <option value="">Любой характер</option>
            {Object.entries(exerciseMovementLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </div>}
      </div>
    </div>
  )
}

export function exerciseMetadata(exercise: Exercise, category?: string) {
  return [
    category ?? 'Неизвестная категория',
    ...exercise.equipment.map(value => exerciseEquipmentLabels[value]),
    category !== exerciseTypeLabels[exercise.type] && exerciseTypeLabels[exercise.type],
    exercise.movementType && exerciseMovementLabels[exercise.movementType],
    exerciseScopeLabels[exercise.scope],
  ].filter(Boolean).join(' · ')
}

export function FavoriteButton({ api, item, onRemoved }: {
  api: ExerciseApi
  item: Exercise
  onRemoved?: () => void
}) {
  const client = useQueryClient()
  const pending = useRef(false)
  const button = useRef<HTMLButtonElement>(null)
  const mutation = useMutation({
    mutationFn: (favorite: boolean) => api.setFavorite(item.id, favorite),
    networkMode: 'always',
    retry: false,
    onSuccess: async (_, next) => {
      if (!next && document.activeElement === button.current) onRemoved?.()
      await Promise.all([
        client.cancelQueries({ queryKey: exerciseQueryKey }),
        client.cancelQueries({ queryKey: exerciseDetailQueryKey(item.id) }),
      ])
      client.setQueryData<ExerciseDetails>(exerciseDetailQueryKey(item.id), previous =>
        previous ? { ...previous, exercise: { ...previous.exercise, favorite: next } } : undefined)
      // Adding a favorite can make a cached favorites-only result incomplete.
      // Reset that result rather than guessing whether the new favorite matches its filters.
      const incomplete = new Set<string>()
      for (const query of client.getQueryCache().findAll({ queryKey: exerciseQueryKey })) {
        const exercises = client.getQueryData<Exercise[]>(query.queryKey)
        if (!exercises) continue
        const filters = query.queryKey[1] as ExerciseFilters | undefined
        if (next && filters?.favoritesOnly && !exercises.some(exercise => exercise.id === item.id)) {
          incomplete.add(query.queryHash)
          continue
        }
        client.setQueryData(query.queryKey, !next && filters?.favoritesOnly
          ? exercises.filter(exercise => exercise.id !== item.id)
          : exercises.map(exercise => exercise.id === item.id ? { ...exercise, favorite: next } : exercise))
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: exerciseDetailQueryKey(item.id) }),
        client.resetQueries({ queryKey: exerciseQueryKey, predicate: query => incomplete.has(query.queryHash) }),
        client.invalidateQueries({ queryKey: exerciseQueryKey, predicate: query => !incomplete.has(query.queryHash) }),
      ])
    },
  })

  async function toggle() {
    if (pending.current) return
    pending.current = true
    try {
      await mutation.mutateAsync(!item.favorite)
    } catch {
      // A failed change leaves the previous favorite state and can be retried.
    } finally {
      pending.current = false
    }
  }

  return (
    <div className="exercise-favorite">
      <IconButton ref={button} label={`Избранное: ${item.name}`} aria-pressed={item.favorite}
        aria-disabled={mutation.isPending} aria-busy={mutation.isPending}
        icon={<Icon name={item.favorite ? 'star-filled' : 'star'} />} onClick={() => void toggle()} />
      {mutation.isError && <Notice tone="error" role="alert">Не удалось изменить избранное. Повторите попытку.</Notice>}
    </div>
  )
}
