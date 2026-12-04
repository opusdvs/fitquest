import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { Workout, WorkoutSet } from '../../shared/api'
import { WorkoutResults } from './workout-results'

afterEach(cleanup)

function show(sets: WorkoutSet[]) {
  const workout: Workout = {
    id: 'workout', startedAt: '2026-12-03T12:46:00Z',
    exercises: [{ id: 'entry', exerciseId: 'press', name: 'Жим гантелей', type: 'strength', sets }],
  }
  render(<WorkoutResults workout={workout} />)
  return within(screen.getByLabelText('Сводка тренировки'))
}

it('computes volume per set and for the entire workout', () => {
  const summary = show([4, 5].map(repetitions => ({ type: 'strength', weightGrams: 22000, repetitions })))
  expect(summary.getByText('198 кг')).toBeTruthy()
  expect(summary.getByText('9')).toBeTruthy()
  const table = within(screen.getByRole('table'))
  expect(table.getByText('88 кг')).toBeTruthy()
  expect(table.getByText('110 кг')).toBeTruthy()
})

it('preserves empty exercises without inventing training volume', () => {
  const summary = show([])
  expect(screen.getByText('Подходов пока нет')).toBeTruthy()
  expect(summary.queryByText('Объём')).toBeNull()
  expect(summary.queryByText('Повторения')).toBeNull()
})

it('distinguishes missing weight from zero and leaves the incomplete total unknown', () => {
  // Read-side fixture for partial data beyond the current write contract.
  const partial = { type: 'strength', repetitions: 4 } as WorkoutSet
  const summary = show([partial, { type: 'strength', repetitions: 5, weightGrams: 0 }])
  expect(summary.getByText('9')).toBeTruthy()
  expect(summary.queryByText('Объём')).toBeNull()
  const table = within(screen.getByRole('table'))
  expect(table.getAllByRole('cell', { name: '—' })).toHaveLength(2)
  expect(table.getAllByRole('cell', { name: '0 кг' })).toHaveLength(2)
})
