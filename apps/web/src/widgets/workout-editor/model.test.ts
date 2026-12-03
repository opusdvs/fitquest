import { describe, expect, it } from 'vitest'
import type { Workout } from '../../shared/api'
import { initExercises, replaceExercise, validateExercises } from './model'

const workout: Workout = { id: 'workout', startedAt: '2026-12-02T05:30:24.123456Z', exercises: [
  { id: 'entry', exerciseId: 'strength', name: 'Снимок', type: 'strength', sets: [{ type: 'strength', repetitions: 8, weightGrams: 22501 }] },
  { id: 'entry2', exerciseId: 'cardio', name: 'Кардио', type: 'cardio', sets: [{ type: 'cardio', durationSeconds: 120 }, { type: 'cardio', durationSeconds: 60, distanceMeters: 0 }] },
] }

describe('workout draft', () => {
  it('round trips a mixed workout preserving entry ids and optional distance', () => {
    const errors = {}
    expect(validateExercises(initExercises(workout), errors)).toEqual(workout.exercises.map(({ id, exerciseId, sets }) => ({ id, exerciseId, sets })))
    expect(errors).toEqual({})
  })

  it('preserves snapshot when selecting same exercise and resets sets on changing type', () => {
    const [entry] = initExercises(workout)
    const same = { id: 'strength', name: 'Новое название', type: 'cardio' as const, categoryId: 'category', scope: 'preset' as const }
    expect(replaceExercise(entry, same)).toBe(entry)
    const replacement = replaceExercise(entry, { ...same, id: 'other' })
    expect(replacement.id).toBe(entry.id)
    expect(replacement.sets).toHaveLength(1)
    expect(replacement.sets[0].repetitions).toBe('')
  })
})
