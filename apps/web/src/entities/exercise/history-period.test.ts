import { expect, it } from 'vitest'
import { historyPeriod } from './history-period'

it('includes the full local day across a clock change', () => {
  expect(historyPeriod('2026-03-29', '2026-03-29', 'Europe/Vilnius')).toEqual({
    from: '2026-03-28T22:00:00Z', before: '2026-03-29T21:00:00Z',
  })
})

it('allows open intervals and rejects reversed dates', () => {
  expect(historyPeriod('', '', 'UTC')).toEqual({ from: undefined, before: undefined })
  expect(historyPeriod('2026-12-03', '2026-12-02', 'UTC')).toBeUndefined()
})

it('rejects invalid dates and keeps query bounds inside the workout date range', () => {
  expect(historyPeriod('2026-02-30', '', 'UTC')).toBeUndefined()
  expect(historyPeriod('', '10000-01-01', 'UTC')).toBeUndefined()
  expect(historyPeriod('0001-01-01', '9999-12-31', 'UTC')).toEqual({
    from: '0001-01-01T00:00:00Z', before: undefined,
  })
})
