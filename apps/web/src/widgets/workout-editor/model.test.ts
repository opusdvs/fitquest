import { describe, expect, it } from 'vitest'
import type { Workout } from '../../shared/api'
import { blankSet, initExercises, replaceExercise, validateExercises, validateSet } from './model'

const workout: Workout = { id: 'workout', startedAt: '2026-12-02T05:30:24.123456Z', exercises: [
  { id: 'entry', exerciseId: 'strength', name: 'Снимок', type: 'strength', sets: [{ type: 'strength' }, { type: 'strength', weightGrams: 0 }, { type: 'strength', repetitions: 2 }, { type: 'strength', repetitions: 8, weightGrams: 22501 }] },
  { id: 'entry2', exerciseId: 'cardio', name: 'Кардио', type: 'cardio', sets: [{ type: 'cardio' }, { type: 'cardio', distanceMeters: 0 }, { type: 'cardio', durationSeconds: 120 }, { type: 'cardio', durationSeconds: 60, distanceMeters: 0 }] },
] }

describe('workout draft', () => {
  it('round trips a workout without exercises', () => {
    const errors = {}
    expect(validateExercises(initExercises({ ...workout, exercises: [] }), errors)).toEqual([])
    expect(errors).toEqual({})
  })

  it('round trips ordered empty, partial and complete sets, preserving entry ids and zero values', () => {
    const errors = {}
    expect(validateExercises(initExercises(workout), errors)).toEqual(workout.exercises.map(({ id, exerciseId, sets }) => ({ id, exerciseId, sets })))
    expect(errors).toEqual({})
  })

  it('rejects explicit zero duration while allowing both time fields to be blank', () => {
    const [, item] = initExercises(workout)
    const errors = {}
    item.sets[0].seconds = '0'
    validateExercises([item], errors)
    expect(errors).toHaveProperty('/exercises/0/sets/0/durationSeconds')
  })

  it('marks the invalid time field in the dialog while accepting either field alone', () => {
    const draft = blankSet()
    expect(validateSet('cardio', { ...draft, seconds: '60' }).errors).toEqual({ seconds: expect.any(String) })
    expect(validateSet('cardio', { ...draft, minutes: '-1' }).errors).toEqual({ minutes: expect.any(String) })
    expect(validateSet('cardio', { ...draft, minutes: '10080', seconds: '1' }).errors).toEqual({ seconds: expect.any(String) })
    expect(validateSet('cardio', { ...draft, minutes: '10080' })).toEqual({ value: { type: 'cardio', durationSeconds: 604800 }, errors: {} })
    expect(validateSet('cardio', { ...draft, seconds: '1' })).toEqual({ value: { type: 'cardio', durationSeconds: 1 }, errors: {} })
  })

  it('preserves snapshot when selecting same exercise and resets sets on changing type', () => {
    const [entry] = initExercises(workout)
    const same = { id: 'strength', name: 'Новое название', type: 'cardio' as const, categoryId: 'category', scope: 'preset' as const, alternatives: [], equipment: [], favorite: false }
    expect(replaceExercise(entry, same)).toBe(entry)
    const replacement = replaceExercise(entry, { ...same, id: 'other' })
    expect(replacement.id).toBe(entry.id)
    expect(replacement.sets).toEqual([])
  })
})
