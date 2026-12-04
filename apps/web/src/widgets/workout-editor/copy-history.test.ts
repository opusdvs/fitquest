import { describe, expect, it } from 'vitest'

import { prepareHistoryCopy } from './copy-history'
import { blankSet, type DraftExercise } from './model'

const strength: DraftExercise = { key: 'exercise', exerciseId: 'bench', name: 'Жим', type: 'strength', sets: [] }

describe('prepareHistoryCopy', () => {
  it('fills only recorded fields, retaining keys, extra sets and equivalent localized input', () => {
    const first = { ...blankSet(), weight: '1,250' }
    const second = { ...blankSet(), repetitions: '12' }
    const exercise = { ...strength, sets: [first, second] }
    const copy = prepareHistoryCopy(exercise, [
      { type: 'strength', weightGrams: 1250, repetitions: 8 },
    ])
    expect(copy.requiresConfirmation).toBe(false)
    expect(copy.sets[0]).toEqual({ ...first, repetitions: '8' })
    expect(copy.sets[1]).toBe(second)
    expect(first.repetitions).toBe('')
  })

  it('requires confirmation before replacing an entered value, including zero and invalid input', () => {
    const exercise = { ...strength, sets: [{ ...blankSet(), weight: '0', repetitions: 'invalid' }] }
    const copy = prepareHistoryCopy(exercise, [{ type: 'strength', weightGrams: 5000, repetitions: 7 }])
    expect(copy.requiresConfirmation).toBe(true)
    expect(copy.sets[0]).toEqual({ ...exercise.sets[0], weight: '5', repetitions: '7' })
    expect(exercise.sets[0].weight).toBe('0')
  })

  it('adds only recorded sets and preserves a recorded zero', () => {
    const copy = prepareHistoryCopy(strength, [
      { type: 'strength' }, { type: 'strength', weightGrams: 0 }, { type: 'strength', repetitions: 2 },
    ])
    expect(copy.requiresConfirmation).toBe(false)
    expect(copy.sets).toHaveLength(2)
    expect(copy.sets[0]).toMatchObject({ weight: '0', repetitions: '' })
    expect(copy.sets[1]).toMatchObject({ repetitions: '2', weight: '' })
    expect(copy.sets[0].key).not.toBe(copy.sets[1].key)
  })

  it('uses the editor duration and distance units and preserves fields missing from the source', () => {
    const row = { ...blankSet(), distance: '1,5' }
    const exercise: DraftExercise = { ...strength, type: 'cardio', sets: [row] }
    const copy = prepareHistoryCopy(exercise, [
      { type: 'cardio', durationSeconds: 72 }, { type: 'cardio', distanceMeters: 1200 },
    ])
    expect(copy.requiresConfirmation).toBe(false)
    expect(copy.sets[0]).toEqual({ ...row, minutes: '1', seconds: '12' })
    expect(copy.sets[1]).toMatchObject({ minutes: '', seconds: '', distance: '1.2' })
    expect(prepareHistoryCopy({ ...exercise, sets: copy.sets }, [{ type: 'cardio', durationSeconds: 15 }]).requiresConfirmation).toBe(true)
  })

  it('keeps the original array when there is nothing to apply', () => {
    const exercise = { ...strength, sets: [{ ...blankSet(), weight: '0,000' }] }
    const copy = prepareHistoryCopy(exercise, [{ type: 'strength', weightGrams: 0 }, { type: 'strength' }])
    expect(copy.sets).toBe(exercise.sets)
    expect(copy.requiresConfirmation).toBe(false)
  })
})

it('protects a duration entered using only one of its two fields', () => {
  const exercise: DraftExercise = {
    ...strength, type: 'cardio', sets: [{ ...blankSet(), minutes: '5' }],
  }
  expect(prepareHistoryCopy(exercise, [{ type: 'cardio', durationSeconds: 320 }]).requiresConfirmation).toBe(true)
  expect(prepareHistoryCopy(exercise, [{ type: 'cardio', durationSeconds: 300 }]).requiresConfirmation).toBe(false)
})
