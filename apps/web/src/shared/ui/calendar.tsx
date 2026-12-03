import type { ComponentPropsWithRef, Ref } from 'react'
import { IconButton } from './actions'
import { Icon } from './icon'
import './calendar.css'

type CalendarDayProps = Omit<
  ComponentPropsWithRef<'button'>,
  'aria-current' | 'aria-label' | 'aria-pressed' | 'children' | 'type'
> & {
  day: number
  label: string
  today?: boolean
  selected?: boolean
  hasRecords?: boolean
}

export function CalendarDay({
  day,
  label,
  today,
  selected = false,
  hasRecords,
  className = '',
  ...props
}: CalendarDayProps) {
  return (
    <button
      {...props}
      type="button"
      className={`fq-calendar-day ${className}`}
      aria-label={label}
      aria-current={today ? 'date' : undefined}
      aria-pressed={selected}
    >
      <span className="fq-calendar-day__face" aria-hidden="true">
        {day}
        {hasRecords && <span className="fq-calendar-day__record" />}
      </span>
    </button>
  )
}

type CalendarMonthHeaderProps = {
  month: string
  onPrevious?: () => void
  onNext?: () => void
  previousRef?: Ref<HTMLButtonElement>
  nextRef?: Ref<HTMLButtonElement>
}

export function CalendarMonthHeader({
  month,
  onPrevious,
  onNext,
  previousRef,
  nextRef,
}: CalendarMonthHeaderProps) {
  return (
    <div className="fq-calendar-month">
      <IconButton
        ref={previousRef}
        label="Предыдущий месяц"
        icon={<Icon name="chevron-left" />}
        onClick={onPrevious}
        disabled={!onPrevious}
      />
      <span className="fq-calendar-month__title" aria-live="polite">{month}</span>
      <IconButton
        ref={nextRef}
        label="Следующий месяц"
        icon={<Icon name="chevron-right" />}
        onClick={onNext}
        disabled={!onNext}
      />
    </div>
  )
}
