import { describe, expect, it } from 'vitest'
import { integerValue, localFields, milliUnits, resolveLocalTime } from './workout-values'

describe('workout values', () => {
  it('accepts exact decimal units and rejects rounding and invalid notation', () => {
    expect(milliUnits('22,501', 2000000)).toBe(22501)
    expect(milliUnits('0', 2000000)).toBe(0)
    expect(milliUnits('2000', 2000000)).toBe(2000000)
    for (const invalid of ['2000.001', '0.0001', '-1', '1e3', '']) expect(milliUnits(invalid, 2000000)).toBeUndefined()
    expect(integerValue('10000', 1, 10000)).toBe(10000)
    expect(integerValue('1.5', 1, 10000)).toBeUndefined()
  })

  it('uses the profile zone, not browser zone', () => {
    expect(localFields('2026-12-02T05:30:24.123456Z', 'Europe/Moscow')).toEqual({ date: '2026-12-02', time: '08:30' })
    expect(resolveLocalTime('2026-12-02', '08:30', 'Europe/Moscow')).toEqual([{ offset: '+03:00', instant: '2026-12-02T05:30:00Z' }])
  })

  it('offers both folds and rejects nonexistent local times including partial-hour and skipped-day transitions', () => {
    expect(resolveLocalTime('2026-10-25', '03:30', 'Europe/Vilnius')).toEqual([
      { offset: '+03:00', instant: '2026-10-25T00:30:00Z' },
      { offset: '+02:00', instant: '2026-10-25T01:30:00Z' },
    ])
    expect(resolveLocalTime('2026-03-29', '03:30', 'Europe/Vilnius')).toEqual([])
    expect(resolveLocalTime('2026-04-05', '01:45', 'Australia/Lord_Howe').map(option => option.offset)).toEqual(['+11:00', '+10:30'])
    expect(resolveLocalTime('2011-12-30', '12:00', 'Pacific/Apia')).toEqual([])
    expect(resolveLocalTime('2026-02-30', '12:00', 'UTC')).toEqual([])
  })
})
