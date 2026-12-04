import { Temporal } from '@js-temporal/polyfill'

// Both date controls are inclusive in the profile's calendar.
export function historyPeriod(first: string, last: string, timeZone: string) {
  try {
    for (const date of [first, last]) {
      if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000'))) return undefined
    }
    const start = first ? Temporal.PlainDate.from(first) : undefined
    const end = last ? Temporal.PlainDate.from(last) : undefined
    if (start && end && Temporal.PlainDate.compare(start, end) > 0) return undefined
    const from = start?.toZonedDateTime(timeZone).toInstant().toString()
    const before = end?.add({ days: 1 }).toZonedDateTime(timeZone).toInstant().toString()
    return {
      from: from?.startsWith('0000') ? undefined : from,
      before: before?.startsWith('+010000') ? undefined : before,
    }
  } catch {
    return undefined
  }
}
