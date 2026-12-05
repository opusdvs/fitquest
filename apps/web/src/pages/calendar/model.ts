import { Temporal } from '@js-temporal/polyfill'
import { calendarDay } from '../../shared/lib/workout-values'

export const firstMonth = '0001-01'
export const lastMonth = '9999-12'

export function normalizeCalendarParams(params: URLSearchParams, today: Temporal.PlainDate) {
  const rawMonth = params.get('month') ?? ''
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth) && rawMonth >= firstMonth
    ? rawMonth : today.toPlainYearMonth().toString()
  const rawDay = params.get('day') ?? ''
  const day = !params.has('month') && !params.has('day') ? today.toString() : calendarDay(rawDay, month)
  const normalized = new URLSearchParams(params)
  normalized.set('month', month)
  if (day) normalized.set('day', day)
  else normalized.delete('day')
  return { month, day, normalized }
}

export function adjacentMonth(month: string, offset: -1 | 1) {
  if ((offset === -1 && month === firstMonth) || (offset === 1 && month === lastMonth)) return undefined
  return Temporal.PlainYearMonth.from(month).add({ months: offset }).toString()
}

export function monthWeeks(month: string) {
  const first = Temporal.PlainYearMonth.from(month).toPlainDate({ day: 1 })
  const offset = first.dayOfWeek - 1
  return Array.from({ length: Math.ceil((first.daysInMonth + offset) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, column) => {
      const day = week * 7 + column - offset + 1
      return day >= 1 && day <= first.daysInMonth ? first.with({ day }) : null
    }),
  )
}

export function monthTitle(month: string) {
  const first = Temporal.PlainYearMonth.from(month).toPlainDate({ day: 1 })
  const name = first.toLocaleString('ru-RU', { month: 'long' })
  return `${name[0].toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`
}

export function dayTitle(date: Temporal.PlainDate) {
  return `${date.toLocaleString('ru-RU', { day: 'numeric', month: 'long' })}, ${date.toLocaleString('ru-RU', { weekday: 'long' })}`
}
