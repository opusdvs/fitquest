import type { Exercise, Workout, ReplaceWorkoutInput } from '../../shared/api'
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
  return { key: key(), exerciseId: exercise.id, name: exercise.name, type: exercise.type, sets: [blankSet()] }
}
export function initExercises(workout?: Workout): DraftExercise[] {
  return workout?.exercises.map(item => ({
    ...item, key: key(),
    sets: item.sets.map(set => set.type === 'strength'
      ? { ...blankSet(), repetitions: String(set.repetitions), weight: String(set.weightGrams / 1000) }
      : { ...blankSet(), minutes: String(Math.floor(set.durationSeconds / 60)), seconds: String(set.durationSeconds % 60), distance: set.distanceMeters === undefined ? '' : String(set.distanceMeters / 1000) }),
  })) ?? []
}

export function replaceExercise(current: DraftExercise, exercise: Exercise): DraftExercise {
  if (current.exerciseId === exercise.id) return current
  return { ...current, exerciseId: exercise.id, name: exercise.name, type: exercise.type, sets: current.type === exercise.type ? current.sets : [blankSet()] }
}

export function validateExercises(items: DraftExercise[], errors: Errors): ReplaceWorkoutInput['exercises'] {
  if (!items.length) errors.exercises = 'Добавьте хотя бы одно упражнение.'
  return items.map((item, ei) => {
    const path = `/exercises/${ei}`
    if (!item.sets.length) errors[`${path}/sets`] = 'Добавьте хотя бы один подход.'
    const sets: ReplaceWorkoutInput['exercises'][number]['sets'] = []
    item.sets.forEach((set, si) => {
      const base = `${path}/sets/${si}`
      if (item.type === 'strength') {
        const repetitions = integerValue(set.repetitions, 1, 10000)
        const weightGrams = milliUnits(set.weight, 2000000)
        if (repetitions === undefined) errors[`${base}/repetitions`] = 'Введите целое число от 1 до 10 000.'
        if (weightGrams === undefined) errors[`${base}/weightGrams`] = 'Введите от 0 до 2 000 кг, до трёх знаков после запятой.'
        if (repetitions !== undefined && weightGrams !== undefined) sets.push({ type: 'strength', repetitions, weightGrams })
      } else {
        const minutes = integerValue(set.minutes || '0', 0, 10080)
        const seconds = integerValue(set.seconds || '0', 0, 59)
        const durationSeconds = (minutes ?? 0) * 60 + (seconds ?? 0)
        const distanceMeters = set.distance.trim() === '' ? undefined : milliUnits(set.distance, 1000000)
        if (minutes === undefined || seconds === undefined || durationSeconds < 1 || durationSeconds > 604800) errors[`${base}/durationSeconds`] = 'Укажите от 1 секунды до 7 дней. В поле секунд введите число от 0 до 59.'
        if (set.distance.trim() !== '' && distanceMeters === undefined) errors[`${base}/distanceMeters`] = 'Введите от 0 до 1 000 км, до трёх знаков после запятой.'
        if (!errors[`${base}/durationSeconds`] && !errors[`${base}/distanceMeters`]) sets.push({ type: 'cardio', durationSeconds, ...(distanceMeters === undefined ? {} : { distanceMeters }) })
      }
    })
    return { ...(item.id ? { id: item.id } : {}), exerciseId: item.exerciseId, sets }
  })
}
