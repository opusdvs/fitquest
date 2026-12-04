import { useId, useState } from 'react'
import { exerciseTypeLabels } from '../../entities/exercise'
import type { Workout, WorkoutExercise, WorkoutSet } from '../../shared/api'
import { formatSetCount } from '../../shared/lib/workout-values'
import { Icon } from '../../shared/ui'
import './workout-results.css'

const numbers = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 })

function amount(value: number | undefined, unit = '', scale = 1) {
  return value == null ? '—' : `${numbers.format(value / scale)}${unit}`
}

function duration(seconds: number | undefined) {
  if (seconds == null) return '—'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  const rest = seconds % 60
  const parts: string[] = []
  if (hours) parts.push(`${hours} ч`)
  if (minutes) parts.push(`${minutes} мин`)
  if (rest || !parts.length) parts.push(`${rest} с`)
  return parts.join(' ')
}

type StrengthSet = Extract<WorkoutSet, { type: 'strength' }>
function volume(set: StrengthSet) {
  if (set.weightGrams == null || set.repetitions == null) return undefined
  return set.weightGrams * set.repetitions
}

// A total needs a recorded value for each applicable set.
function total(values: (number | undefined)[]) {
  if (!values.length) return undefined
  let sum = 0
  for (const value of values) {
    if (value == null) return undefined
    sum += value
  }
  return sum
}

function statistics(sets: WorkoutSet[]) {
  const strength = sets.filter((set): set is StrengthSet => set.type === 'strength')
  const cardio = sets.filter((set): set is Extract<WorkoutSet, { type: 'cardio' }> => set.type === 'cardio')
  return {
    repetitions: total(strength.map(set => set.repetitions)),
    volumeGrams: total(strength.map(volume)),
    seconds: total(cardio.map(set => set.durationSeconds)),
    meters: total(cardio.map(set => set.distanceMeters)),
  }
}

function SetTable({ exercise }: { exercise: WorkoutExercise }) {
  if (!exercise.sets.length) return <p className="workout-results__empty">Подходов пока нет</p>
  const columns = exercise.type === 'strength' ? ['Подход', 'Вес', 'Повторения', 'Объём'] : ['Подход', 'Время', 'Дистанция']
  return <table data-type={exercise.type} aria-label={`Подходы: ${exercise.name}`}>
    <thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{exercise.sets.map((set, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: The server returns ordered sets without IDs.
      <tr key={index}>
        <th scope="row">{index + 1}</th>
        {set.type === 'strength' ? <>
          <td>{amount(set.weightGrams, ' кг', 1000)}</td>
          <td>{amount(set.repetitions)}</td>
          <td>{amount(volume(set), ' кг', 1000)}</td>
        </> : <>
          <td>{duration(set.durationSeconds)}</td>
          <td>{amount(set.distanceMeters, ' км', 1000)}</td>
        </>}
      </tr>
    ))}</tbody>
  </table>
}

function ExerciseResult({ exercise, index, category }: { exercise: WorkoutExercise; index: number; category?: string }) {
  const [expanded, setExpanded] = useState(true)
  const panelId = useId()
  const nameId = useId()
  const { volumeGrams, seconds, meters } = statistics(exercise.sets)
  return <article className="workout-results__exercise">
    <h2 aria-labelledby={nameId}>
      <button type="button" className="workout-results__toggle" aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded(!expanded)}>
        <span className="workout-results__number">{index + 1}</span>
        <span className="workout-results__labels">
          <strong id={nameId}>{exercise.name}</strong>
          <span className="workout-results__meta">
            <span>{category ?? exerciseTypeLabels[exercise.type]}</span>
            <span>{formatSetCount(exercise.sets.length)}</span>
          </span>
        </span>
        <Icon name="chevron-down" size="small" />
      </button>
    </h2>
    <div id={panelId} hidden={!expanded}>
      <SetTable exercise={exercise} />
      {(volumeGrams != null || seconds != null || meters != null) && <dl className="workout-results__totals">
        {volumeGrams != null && <div><dt>Объём упражнения</dt><dd>{amount(volumeGrams, ' кг', 1000)}</dd></div>}
        {seconds != null && <div><dt>Время кардио</dt><dd>{duration(seconds)}</dd></div>}
        {meters != null && <div><dt>Дистанция</dt><dd>{amount(meters, ' км', 1000)}</dd></div>}
      </dl>}
    </div>
  </article>
}

type Props = { workout: Workout; categoriesByExercise?: ReadonlyMap<string, string> }

export function WorkoutResults({ workout, categoriesByExercise }: Props) {
  const sets = workout.exercises.flatMap(item => item.sets)
  const stats = statistics(sets)
  return <>
    <dl className="workout-results__metrics" aria-label="Сводка тренировки">
      <div><dt>Упражнения</dt><dd>{amount(workout.exercises.length)}</dd></div>
      <div><dt>Подходы</dt><dd>{amount(sets.length)}</dd></div>
      {stats.repetitions != null && <div><dt>Повторения</dt><dd>{amount(stats.repetitions)}</dd></div>}
      {stats.volumeGrams != null && <div><dt>Объём</dt><dd>{amount(stats.volumeGrams, ' кг', 1000)}</dd></div>}
      {stats.seconds != null && <div><dt>Время кардио</dt><dd>{duration(stats.seconds)}</dd></div>}
    </dl>
    <div className="workout-results__list">
      {workout.exercises.map((exercise, index) => <ExerciseResult key={exercise.id} exercise={exercise}
        index={index} category={categoriesByExercise?.get(exercise.exerciseId)} />)}
    </div>
  </>
}
