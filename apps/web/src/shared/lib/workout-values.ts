import { Temporal } from '@js-temporal/polyfill'

export function calendarDay(day: string, month: string | null): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '0001-01-01' || day.slice(0, 7) !== month) return undefined
  try {
    return Temporal.PlainDate.from(day).toString()
  } catch {
    return undefined
  }
}

export function integerValue(raw: string, min: number, max: number): number | undefined {
  if (!/^\d+$/.test(raw.trim())) return undefined
  const value = Number(raw.trim())
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : undefined
}

export function milliUnits(raw: string, max: number): number | undefined {
  const match = /^(\d+)(?:[.,](\d{1,3}))?$/.exec(raw.trim())
  if (!match) return undefined
  const value = Number(match[1]) * 1000 + Number((match[2] ?? '').padEnd(3, '0'))
  return Number.isSafeInteger(value) && value <= max ? value : undefined
}

export function offsetAtInstant(instant: string, zone: string) {
  return Temporal.Instant.from(instant).toZonedDateTimeISO(zone).offset
}

export function localFields(instant: string, zone: string) {
  const local = Temporal.Instant.from(instant).toZonedDateTimeISO(zone)
  return { date: local.toPlainDate().toString(), time: local.toPlainTime().toString({ smallestUnit: 'minute' }) }
}

export function resolveLocalTime(date: string, time: string, zone: string) {
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return []
    const plain = Temporal.PlainDateTime.from(`${date}T${time}`)
    const early = plain.toZonedDateTime(zone, { disambiguation: 'earlier' })
    const late = plain.toZonedDateTime(zone, { disambiguation: 'later' })
    if (!early.toPlainDateTime().equals(plain) || !late.toPlainDateTime().equals(plain)) return []
    return (early.equals(late) ? [early] : [early, late]).filter(value => {
      const year = value.toInstant().toZonedDateTimeISO('UTC').year
      return year >= 1 && year <= 9999
    }).map(value => ({ offset: value.offset, instant: value.toInstant().toString() }))
  } catch {
    return []
  }
}

const setPlural = new Intl.PluralRules('ru')
export function formatSetCount(count: number) {
  const plural = setPlural.select(count)
  return `${count} ${plural === 'one' ? 'подход' : plural === 'few' ? 'подхода' : 'подходов'}`
}
