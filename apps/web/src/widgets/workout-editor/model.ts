import type { Exercise, Workout, WorkoutSet, ReplaceWorkoutInput } from '../../shared/api'
import { integerValue, milliUnits } from '../../shared/lib/workout-values'

type SetInput = { key: string; repetitions: string; weight: string; minutes: string; seconds: string; distance: string }
export type DraftExercise = { key: string; id?: string; exerciseId: string; name: string; type: Exercise['type']; sets: SetInput[] }
export type Errors = Record<string, string>
let nextKey = 0
const key = () => String(++nextKey)

export function blankSet(): SetInput {
  return { key: key(), repetitions: '', weight: '', minutes: '', seconds: '', distance: '' }
}
export function newExercise(exercise: Exercise): DraftExercise {
  return { key: key(), exerciseId: exercise.id, name: exercise.name, type: exercise.type, sets: [] }
}
function draftSet(set: WorkoutSet): SetInput {
  const draft = blankSet()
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

export function initExercises(workout?: Workout): DraftExercise[] {
  return workout?.exercises.map(item => ({
    ...item, key: key(), sets: item.sets.map(draftSet),
  })) ?? []
}

export function replaceExercise(current: DraftExercise, exercise: Exercise): DraftExercise {
  if (current.exerciseId === exercise.id) return current
  return { ...current, exerciseId: exercise.id, name: exercise.name, type: exercise.type, sets: current.type === exercise.type ? current.sets : [] }
}

export function validateExercises(items: DraftExercise[], errors: Errors): ReplaceWorkoutInput['exercises'] {
  if (!items.length) errors.exercises = 'Добавьте хотя бы одно упражнение.'
  return items.map((item, ei) => {
    const path = `/exercises/${ei}`
    const sets: ReplaceWorkoutInput['exercises'][number]['sets'] = []
    item.sets.forEach((set, si) => {
      const base = `${path}/sets/${si}`
      if (item.type === 'strength') {
        const repetitions = integerValue(set.repetitions, 1, 10000)
        const weightGrams = milliUnits(set.weight, 2000000)
        if (set.repetitions.trim() && repetitions === undefined) errors[`${base}/repetitions`] = 'Введите целое число от 1 до 10 000.'
        if (set.weight.trim() && weightGrams === undefined) errors[`${base}/weightGrams`] = 'Введите от 0 до 2 000 кг, до трёх знаков после запятой.'
        const result: WorkoutSet = { type: 'strength' }
        if (repetitions !== undefined) result.repetitions = repetitions
        if (weightGrams !== undefined) result.weightGrams = weightGrams
        sets.push(result)
      } else {
        const minutes = integerValue(set.minutes.trim() || '0', 0, 10080)
        const seconds = integerValue(set.seconds.trim() || '0', 0, 59)
        const hasDuration = Boolean(set.minutes.trim() || set.seconds.trim())
        const durationSeconds = (minutes ?? 0) * 60 + (seconds ?? 0)
        const distanceMeters = set.distance.trim() === '' ? undefined : milliUnits(set.distance, 1000000)
        if (minutes === undefined || seconds === undefined || (hasDuration && durationSeconds < 1) || durationSeconds > 604800) errors[`${base}/durationSeconds`] = 'Укажите от 1 секунды до 7 дней. В поле секунд введите число от 0 до 59.'
        if (set.distance.trim() !== '' && distanceMeters === undefined) errors[`${base}/distanceMeters`] = 'Введите от 0 до 1 000 км, до трёх знаков после запятой.'
        const result: WorkoutSet = { type: 'cardio' }
        if (hasDuration) result.durationSeconds = durationSeconds
        if (distanceMeters !== undefined) result.distanceMeters = distanceMeters
        sets.push(result)
      }
    })
    return { ...(item.id ? { id: item.id } : {}), exerciseId: item.exerciseId, sets }
  })
}
