import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { categoryQueryKey, exerciseEquipmentLabels, exerciseMovementLabels, exerciseQueryKey, exerciseTypeLabels, type ExerciseApi } from '../../entities/exercise'
import { ApiError, type CreateExerciseInput, type Exercise, type ExerciseCategory, type ExerciseEquipment, type ExerciseMovementType } from '../../shared/api'
import { Button, Checkbox, Dialog, Notice, Select, TextField } from '../../shared/ui'
import './styles.css'

type Field = keyof CreateExerciseInput
type Errors = Partial<Record<Field, string>>

type Props = {
  api: ExerciseApi
  categories: ExerciseCategory[]
  initialCategoryId?: string
  categoriesFetching: boolean
  categoriesError: boolean
  retryCategories: () => void
  onClose: () => void
  onCreated: (exercise: Exercise) => void
}

export function CreateExerciseDialog({
  api, categories, initialCategoryId, categoriesFetching, categoriesError, retryCategories, onClose, onCreated,
}: Props) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [categoryId, setCategoryId] = useState(initialCategoryId ?? '')
  const [type, setType] = useState<CreateExerciseInput['type'] | ''>('')
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [aliases, setAliases] = useState('')
  const [equipment, setEquipment] = useState<ExerciseEquipment[]>([])
  const [movementType, setMovementType] = useState<ExerciseMovementType | ''>('')
  const detailsId = useId()
  const [errors, setErrors] = useState<Errors>({})
  const [message, setMessage] = useState('')
  const pending = useRef(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const categoryRef = useRef<HTMLSelectElement>(null)
  const typeRef = useRef<HTMLSelectElement>(null)
  const aliasesRef = useRef<HTMLInputElement>(null)
  const equipmentRef = useRef<HTMLInputElement>(null)
  const movementRef = useRef<HTMLSelectElement>(null)
  const detailsRef = useRef<HTMLButtonElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const needsCategoryFocus = useRef(false)
  const [errorFocus, setErrorFocus] = useState<Field>()
  const mutation = useMutation({
    mutationFn: (body: CreateExerciseInput) => api.createExercise(body),
    retry: false,
    networkMode: 'always',
  })

  useEffect(() => {
    if (!needsCategoryFocus.current || categoriesFetching || mutation.isPending) return
    if (categoriesError) retryRef.current?.focus()
    else if (categories.length > 0) {
      categoryRef.current?.focus()
      needsCategoryFocus.current = false
    } else {
      nameRef.current?.focus()
      needsCategoryFocus.current = false
    }
  }, [categoriesFetching, mutation.isPending, categoriesError, categories.length])

  useEffect(() => {
    if (!errorFocus || mutation.isPending) return
    if (errorFocus === 'name') nameRef.current?.focus()
    else if (errorFocus === 'categoryId') categoryRef.current?.focus()
    else if (errorFocus === 'type') typeRef.current?.focus()
    else if (errorFocus === 'alternatives') aliasesRef.current?.focus()
    else if (errorFocus === 'equipment') equipmentRef.current?.focus()
    else (movementRef.current ?? detailsRef.current)?.focus()
    setErrorFocus(undefined)
  }, [errorFocus, mutation.isPending])

  function focusFirst(next: Errors) {
    if (next.alternatives || next.equipment || next.movementType) setDetailsOpen(true)
    setErrorFocus(next.name ? 'name' : next.categoryId ? 'categoryId' : next.type ? 'type'
      : next.alternatives ? 'alternatives' : next.equipment ? 'equipment' : next.movementType ? 'movementType' : undefined)
  }

  function clearError(field: Field) {
    setErrors(previous => ({ ...previous, [field]: undefined }))
    setMessage('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const normalizedName = name.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
    const length = Array.from(normalizedName).length
    const alternatives = aliases.split(',').map(value => value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')).filter(Boolean)
    const normalized = [normalizedName, ...alternatives]
      .map(value => value.toLocaleLowerCase('ru').replaceAll('ё', 'е').replace(/\p{White_Space}+/gu, ' '))
    const next: Errors = {}
    if (length < 1 || length > 120 || normalizedName.includes('\0')) next.name = 'Введите название от 1 до 120 символов.'
    if (!categories.some(category => category.id === categoryId)) next.categoryId = 'Выберите доступную категорию.'
    if (!type) next.type = 'Выберите тип упражнения.'
    if (alternatives.length > 10 || alternatives.some(value => Array.from(value).length > 120 || value.includes('\0'))) {
      next.alternatives = 'Введите до 10 названий длиной до 120 символов.'
    } else if (new Set(normalized).size !== normalized.length) {
      next.alternatives = 'Названия не должны повторяться.'
    }
    setErrors(next)
    setMessage('')
    if (Object.keys(next).length || !type) {
      focusFirst(next)
      return
    }
    if (categoriesFetching || categoriesError) return

    pending.current = true
    try {
      const exercise = await mutation.mutateAsync({
        name: normalizedName, categoryId, type,
        ...(alternatives.length ? { alternatives } : {}),
        ...(equipment.length ? { equipment } : {}),
        ...(type === 'strength' && movementType ? { movementType } : {}),
      })
      void queryClient.invalidateQueries({ queryKey: exerciseQueryKey })
      onCreated(exercise)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      if (error instanceof ApiError) {
        if (error.status === 404) {
          needsCategoryFocus.current = true
          setCategoryId('')
          setErrors({ categoryId: 'Категория недоступна. Выберите другую категорию.' })
          void queryClient.invalidateQueries({ queryKey: categoryQueryKey })
        } else if (error.status === 422) {
          const mapped: Errors = {}
          for (const entry of error.fieldErrors) {
            const field = entry.field.replace(/^\//, '').split('/')[0]
            if ((entry.location === undefined || entry.location === 'body') &&
                (field === 'name' || field === 'categoryId' || field === 'type' ||
                  field === 'alternatives' || field === 'equipment' || field === 'movementType')) mapped[field] = entry.message
          }
          setErrors(mapped)
          setMessage(error.message)
          focusFirst(mapped)
        } else {
          setMessage(error.message)
        }
      } else {
        setMessage('Не удалось сохранить упражнение. Попробуйте ещё раз.')
      }
    } finally {
      pending.current = false
    }
  }

  return (
    <Dialog open title="Создать личное упражнение" layout="wide" initialFocusRef={nameRef}
      closeOnEscape={!mutation.isPending} onClose={() => { if (!pending.current) onClose() }}>
      <form className="create-exercise-form" noValidate onSubmit={submit}>
        {message && <Notice tone="error" role="alert">{message}</Notice>}
        <TextField ref={nameRef} label="Название" value={name} error={errors.name} required
          onChange={event => { setName(event.target.value); clearError('name') }} readOnly={mutation.isPending} />
        <Select ref={categoryRef} label="Категория" placeholder="Выберите категорию" required
          error={errors.categoryId} value={categories.some(category => category.id === categoryId) ? categoryId : ''}
          onChange={event => { setCategoryId(event.target.value); clearError('categoryId') }}
          disabled={mutation.isPending || categoriesFetching || categoriesError || categories.length === 0}>
          {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </Select>
        {categoriesFetching && <p role="status">Загружаем категории…</p>}
        {categoriesError && <Notice tone="error">Не удалось загрузить категории. <Button ref={retryRef} tone="text" onClick={retryCategories}>Повторить</Button></Notice>}
        {!categoriesFetching && !categoriesError && categories.length === 0 && <p role="status">Нет доступных категорий.</p>}
        <Select ref={typeRef} label="Тип упражнения" placeholder="Выберите тип" required error={errors.type}
          value={type} disabled={mutation.isPending}
          onChange={event => {
            const value = event.target.value as CreateExerciseInput['type'] | ''
            setType(value)
            clearError('type')
            if (value !== 'strength') { setMovementType(''); clearError('movementType') }
          }}>
          <option value="strength">{exerciseTypeLabels.strength}</option>
          <option value="cardio">{exerciseTypeLabels.cardio}</option>
        </Select>
        <Button ref={detailsRef} tone="secondary" aria-expanded={detailsOpen} aria-controls={detailsId}
          onClick={() => setDetailsOpen(value => !value)}>Дополнительные сведения</Button>
        <div id={detailsId} hidden={!detailsOpen}>
          {detailsOpen && <div className="create-exercise-details">
            <TextField ref={aliasesRef} label="Альтернативные названия" value={aliases}
              hint="До 10 названий через запятую." error={errors.alternatives}
              onChange={event => { setAliases(event.target.value); clearError('alternatives') }} readOnly={mutation.isPending} />
            <fieldset className="create-exercise-equipment" disabled={mutation.isPending}
              aria-invalid={errors.equipment ? true : undefined}
              aria-describedby={errors.equipment ? `${detailsId}-equipment-error` : undefined}>
              <legend>Оборудование</legend>
              <div className="create-exercise-equipment__options">
                {Object.entries(exerciseEquipmentLabels).map(([value, label], index) => (
                  <Checkbox key={value} ref={index === 0 ? equipmentRef : undefined} label={label}
                    checked={equipment.includes(value as ExerciseEquipment)}
                    aria-invalid={errors.equipment ? true : undefined}
                    aria-describedby={errors.equipment ? `${detailsId}-equipment-error` : undefined}
                    onChange={event => {
                      const entry = value as ExerciseEquipment
                      const checked = event.target.checked
                      setEquipment(previous => checked ? [...previous, entry] : previous.filter(item => item !== entry))
                      clearError('equipment')
                    }} />
                ))}
              </div>
              {errors.equipment && <p className="fq-field-error" id={`${detailsId}-equipment-error`}>{errors.equipment}</p>}
            </fieldset>
            {type === 'strength' && <Select ref={movementRef} label="Характер упражнения" value={movementType}
              error={errors.movementType} disabled={mutation.isPending}
              onChange={event => { setMovementType(event.target.value as ExerciseMovementType | ''); clearError('movementType') }}>
              <option value="">Не указан</option>
              {Object.entries(exerciseMovementLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>}
          </div>}
        </div>
        <div className="create-exercise-actions">
          <Button type="submit" loadingLabel={mutation.isPending ? 'Сохраняем…' : undefined}
            disabled={categoriesFetching || categoriesError || categories.length === 0}>Сохранить</Button>
          <Button tone="secondary" disabled={mutation.isPending} onClick={onClose}>Отмена</Button>
        </div>
      </form>
    </Dialog>
  )
}
