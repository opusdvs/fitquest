import type { WorkoutSet } from '../../shared/api'
import { integerValue, milliUnits } from '../../shared/lib/workout-values'
import { draftSet, type DraftExercise, validateSet } from './model'

const fields = ['weight', 'repetitions', 'minutes', 'seconds', 'distance'] as const

function sameValue(field: typeof fields[number], current: string, previous: string) {
  if (current === previous) return true
  const parse = field === 'weight' || field === 'distance'
    ? (value: string) => milliUnits(value, Number.MAX_SAFE_INTEGER)
    : (value: string) => integerValue(value, 0, Number.MAX_SAFE_INTEGER)
  return parse(current) === parse(previous)
}

export function prepareHistoryCopy(exercise: DraftExercise, previousSets: WorkoutSet[]) {
  const sets = [...exercise.sets]
  let requiresConfirmation = false
  let changed = false
  let index = 0

  for (const previous of previousSets) {
    if (previous.type !== exercise.type) continue
    const source = draftSet(previous)
    if (fields.every(field => source[field] === '')) continue

    const current = sets[index]
    if (current) {
      const updated = { ...current }
      // Minutes and seconds edit a single saved value; either field alone can already express a duration.
      if (previous.type === 'cardio' && previous.durationSeconds !== undefined && (current.minutes.trim() || current.seconds.trim())) {
        const { value } = validateSet('cardio', current)
        if (value.type === 'cardio' && value.durationSeconds !== previous.durationSeconds) requiresConfirmation = true
      }
      for (const field of fields) {
        if (source[field] === '' || sameValue(field, current[field], source[field])) continue
        if (current[field].trim() !== '') requiresConfirmation = true
        updated[field] = source[field]
        sets[index] = updated
        changed = true
      }
    } else {
      sets.push(source)
      changed = true
    }
    index++
  }
  return { sets: changed ? sets : exercise.sets, requiresConfirmation }
}
