import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { Workout, WorkoutSet } from '../../shared/api'
import { WorkoutSummary } from './workout-summary'

afterEach(cleanup)

function show(sets: WorkoutSet[]) {
  const workout: Workout = {
    id: 'workout', startedAt: '2026-12-03T12:46:00Z',
    exercises: [{ id: 'entry', exerciseId: 'press', name: 'Жим гантелей', type: 'strength', sets }],
  }
  render(<WorkoutSummary workout={workout} />)
  return within(screen.getByLabelText('Сводка тренировки'))
}

it('computes volume for the entire workout', () => {
  const summary = show([4, 5].map(repetitions => ({ type: 'strength', weightGrams: 22000, repetitions })))
  expect(summary.getByText('198 кг')).toBeTruthy()
  expect(summary.getByText('9')).toBeTruthy()
})

it('preserves empty exercises without inventing training volume', () => {
  const summary = show([])
  expect(summary.queryByText('Объём')).toBeNull()
  expect(summary.queryByText('Повторения')).toBeNull()
})

it('shows zero exercises and sets for a workout without exercises', () => {
  render(<WorkoutSummary workout={{ id: 'workout', startedAt: '2026-12-03T12:46:00Z', exercises: [] }} />)
  const summary = screen.getByLabelText('Сводка тренировки')
  expect(Array.from(summary.querySelectorAll('dt'), term => [term.textContent, term.nextElementSibling?.textContent])).toEqual([
    ['Упражнения', '0'], ['Подходы', '0'],
  ])
})

it('distinguishes missing weight from zero and totals only recorded values', () => {
  const partial: WorkoutSet = { type: 'strength', repetitions: 4 }
  const summary = show([partial, { type: 'strength', repetitions: 5, weightGrams: 0 }])
  expect(summary.getByText('9')).toBeTruthy()
  expect(summary.getByText('0 кг')).toBeTruthy()
})
