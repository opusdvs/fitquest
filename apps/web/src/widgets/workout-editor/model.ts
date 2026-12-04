import type { Exercise, Workout, WorkoutSet, ReplaceWorkoutInput } from '../../shared/api'
import { integerValue, milliUnits } from '../../shared/lib/workout-values'

export type SetInput = { key: string; repetitions: string; weight: string; minutes: string; seconds: string; distance: string }
export type DraftExercise = { key: string; id?: string; exerciseId: string; name: string; type: Exercise['type']; sets: SetInput[] }
export type Errors = Record<string, string>
let nextKey = 0
const key = () => String(++nextKey)

export function blankSet(setKey = key()): SetInput {
  return { key: setKey, repetitions: '', weight: '', minutes: '', seconds: '', distance: '' }
}
export function newExercise(exercise: Exercise): DraftExercise {
  return { key: key(), exerciseId: exercise.id, name: exercise.name, type: exercise.type, sets: [] }
}
export function draftSet(set: WorkoutSet, setKey?: string): SetInput {
  const draft = blankSet(setKey)
  if (set.type === 'strength') {
    if (set.repetitions !== undefined) draft.repetitions = String(set.repetitions)
    if (set.weightGrams !== undefined) draft.weight = String(set.weightGrams / 1000)
  } else {
    if (set.durationSeconds !== undefined) {
      draft.minutes = String(Math.floor(set.durationSeconds / 60))
      draft.seconds = String(set.durationSeconds % 60)
    }
    if (set.distanceMeters !== undefined) draft.distance = String(set.distanceMeters / 1000)
  }
  return draft
}

export function initExercises(workout?: Workout, existing?: DraftExercise[]): DraftExercise[] {
  return workout?.exercises.map((item, index) => ({
    ...item, key: existing?.[index]?.key ?? key(),
    sets: item.sets.map((set, setIndex) => draftSet(set, existing?.[index]?.sets[setIndex]?.key)),
  })) ?? []
}

export function replaceExercise(current: DraftExercise, exercise: Exercise): DraftExercise {
  if (current.exerciseId === exercise.id) return current
  return { ...current, exerciseId: exercise.id, name: exercise.name, type: exercise.type, sets: current.type === exercise.type ? current.sets : [] }
}

type SetField = Exclude<keyof SetInput, 'key'>
const apiFields: Record<SetField, string> = {
  repetitions: 'repetitions', weight: 'weightGrams', minutes: 'durationSeconds',
  seconds: 'durationSeconds', distance: 'distanceMeters',
}

export function changedSetFields(previous: SetInput, next: SetInput) {
  return (Object.keys(apiFields) as SetField[])
    .filter(field => previous[field] !== next[field])
    .map(field => apiFields[field])
}

export function validateSet(type: Exercise['type'], set: SetInput) {
  const errors: Partial<Record<SetField, string>> = {}
  if (type === 'strength') {
    const value: WorkoutSet = { type }
    const repetitions = integerValue(set.repetitions, 1, 10000)
    const weightGrams = milliUnits(set.weight, 2000000)
    if (repetitions !== undefined) value.repetitions = repetitions
    else if (set.repetitions.trim()) errors.repetitions = 'Введите целое число от 1 до 10 000.'
    if (weightGrams !== undefined) value.weightGrams = weightGrams
    else if (set.weight.trim()) errors.weight = 'Введите от 0 до 2 000 кг, до трёх знаков после запятой.'
    return { value, errors }
  }

  const value: WorkoutSet = { type }
  if (set.minutes.trim() || set.seconds.trim()) {
    const minutes = integerValue(set.minutes.trim() || '0', 0, 10080)
    const seconds = integerValue(set.seconds.trim() || '0', 0, 59)
    if (minutes === undefined) errors.minutes = 'Введите целое число минут от 0 до 10 080.'
    if (seconds === undefined) errors.seconds = 'Введите целое число секунд от 0 до 59.'
    if (minutes !== undefined && seconds !== undefined) {
      const duration = minutes * 60 + seconds
      if (duration < 1 || duration > 604800) {
        errors[set.seconds.trim() ? 'seconds' : 'minutes'] = 'Укажите длительность от 1 секунды до 7 дней.'
      } else {
        value.durationSeconds = duration
      }
    }
  }
  if (set.distance.trim()) {
    const distanceMeters = milliUnits(set.distance, 1000000)
    if (distanceMeters === undefined) errors.distance = 'Введите от 0 до 1 000 км, до трёх знаков после запятой.'
    else value.distanceMeters = distanceMeters
  }
  return { value, errors }
}

export function validateExercises(items: DraftExercise[], errors: Errors): ReplaceWorkoutInput['exercises'] {
  if (!items.length) errors.exercises = 'Добавьте хотя бы одно упражнение.'
  return items.map((item, ei) => {
    const sets = item.sets.map((set, si) => {
      const result = validateSet(item.type, set)
      for (const [field, message] of Object.entries(result.errors)) {
        const apiField = apiFields[field as SetField]
        errors[`/exercises/${ei}/sets/${si}/${apiField}`] = apiField === 'durationSeconds'
          ? 'Укажите от 1 секунды до 7 дней. В поле секунд введите число от 0 до 59.'
          : message
      }
      return result.value
    })
    return { ...(item.id ? { id: item.id } : {}), exerciseId: item.exerciseId, sets }
  })
}
