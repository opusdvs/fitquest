import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { integerValue, milliUnits } from '../../shared/lib/workout-values'
import { Button, Dialog, IconButton, NumberField } from '../../shared/ui'
import { blankSet, validateSet, type DraftExercise, type Errors, type SetInput } from './model'

type Props = {
  exercise: DraftExercise
  existing?: SetInput
  number: number
  errors: Errors
  path?: string
  onRemove?: () => void
  onApply: (set: SetInput) => void
  onClose: () => void
}

function nextValue(field: 'weight' | 'repetitions', raw: string, direction: number) {
  if (!raw.trim()) return direction > 0 ? '1' : undefined
  const weight = field === 'weight'
  const value = weight ? milliUnits(raw, 2000000) : integerValue(raw, 1, 10000)
  if (value === undefined) return undefined

  const unit = weight ? 1000 : 1
  const next = value + direction * unit
  if (next < (weight ? 0 : 1) || next > (weight ? 2000000 : 10000)) return undefined
  return String(next / unit).replace('.', ',')
}

export function SetDialog({ exercise, existing, number, errors: serverErrors, path, onApply, onClose, onRemove }: Props) {
  const [draft, setDraft] = useState(() => existing ?? blankSet())
  const [attempted, setAttempted] = useState(false)
  const [invalidSubmit, setInvalidSubmit] = useState(0)
  const formId = useId()
  const form = useRef<HTMLFormElement>(null)
  const firstInput = useRef<HTMLInputElement>(null)
  const repetitionsInput = useRef<HTMLInputElement>(null)
  const { errors } = validateSet(exercise.type, draft)
  useLayoutEffect(() => {
    if (invalidSubmit) form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus()
  }, [invalidSubmit])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (Object.keys(errors).length) {
      setAttempted(true)
      setInvalidSubmit(count => count + 1)
      return
    }
    onApply(draft)
  }

  function fieldError(field: Exclude<keyof SetInput, 'key'>, apiField: string) {
    if (attempted && errors[field]) return errors[field]
    if (!existing) return undefined
    const unchanged = apiField === 'durationSeconds'
      ? draft.minutes === existing.minutes && draft.seconds === existing.seconds
      : draft[field] === existing[field]
    return unchanged ? serverErrors[`${path}/${apiField}`] : undefined
  }

  function change(field: Exclude<keyof SetInput, 'key'>, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }))
  }

  function strengthRow(field: 'weight' | 'repetitions') {
    const weight = field === 'weight'
    const target = weight ? 'вес' : 'число повторений'
    const less = nextValue(field, draft[field], -1)
    const more = nextValue(field, draft[field], 1)
    const input = weight ? firstInput : repetitionsInput
    function step(value: string | undefined, direction: number) {
      if (value === undefined) return
      change(field, value)
      if (nextValue(field, value, direction) === undefined) input.current?.focus()
    }

    return (
      <div className="add-set-dialog__row">
        <NumberField ref={input} label={weight ? 'Вес' : 'Повторения'}
          kind={weight ? 'decimal' : 'integer'} unit={weight ? 'кг' : undefined}
          value={draft[field]} error={fieldError(field, weight ? 'weightGrams' : 'repetitions')}
          onChange={event => change(field, event.target.value)} />
        <IconButton label={`Уменьшить ${target}`} icon="−" disabled={less === undefined}
          onClick={() => step(less, -1)} />
        <IconButton label={`Увеличить ${target}`} icon="+" disabled={more === undefined}
          onClick={() => step(more, 1)} />
      </div>
    )
  }

  return (
    <Dialog open layout="wide" title={`Подход №${number}`}
      initialFocusRef={firstInput} onClose={onClose}
      actions={<>
        {onRemove && <Button tone="text" onClick={onRemove}>Удалить подход</Button>}
        <Button tone="secondary" onClick={onClose}>Отмена</Button>
        <Button type="submit" form={formId}>{existing ? 'Применить' : 'Добавить'}</Button>
      </>}>
      <p>{exercise.name}</p>
      <form className="add-set-dialog__form" id={formId} ref={form} onSubmit={submit} noValidate>
        {exercise.type === 'strength' ? <>
          {strengthRow('weight')}
          {strengthRow('repetitions')}
        </> : <>
          <NumberField ref={firstInput} label="Минуты" value={draft.minutes}
            error={fieldError('minutes', 'durationSeconds')} onChange={event => change('minutes', event.target.value)} />
          <NumberField label="Секунды" value={draft.seconds}
            error={fieldError('seconds', 'durationSeconds')} onChange={event => change('seconds', event.target.value)} />
          <NumberField label="Дистанция" kind="decimal" unit="км" value={draft.distance}
            error={fieldError('distance', 'distanceMeters')} onChange={event => change('distance', event.target.value)} />
        </>}
      </form>
    </Dialog>
  )
}
