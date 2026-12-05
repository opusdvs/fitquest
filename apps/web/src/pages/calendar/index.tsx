import { Temporal } from '@js-temporal/polyfill'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { calendarViewQueryKey, useCalendarMonth, type CalendarApi, type CalendarView, type WorkoutApi } from '../../entities/workout'
import { useCreateWorkout } from '../../features/create-workout'
import { formatWorkoutTime } from '../../shared/lib/workout-time'
import { Button, CalendarDay, CalendarMonthHeader, Card, ContentState, ListRow, Notice } from '../../shared/ui'
import { adjacentMonth, dayTitle, firstMonth, lastMonth, monthTitle, monthWeeks, normalizeCalendarParams } from './model'
import './styles.css'

const weekdays = [
  ['Пн', 'Понедельник'], ['Вт', 'Вторник'], ['Ср', 'Среда'], ['Чт', 'Четверг'],
  ['Пт', 'Пятница'], ['Сб', 'Суббота'], ['Вс', 'Воскресенье'],
] as const
const arrowOffsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

type GridProps = {
  month: string
  today: Temporal.PlainDate
  selected?: string
  records?: ReadonlySet<string>
  select: (date: string) => void
}

function MonthGrid({ month, today, selected, records, select }: GridProps) {
  const [focus, setFocus] = useState<{ selection?: string; day: number }>()
  const buttons = useRef(new Map<number, HTMLButtonElement>())
  const initialDay = selected ? Temporal.PlainDate.from(selected).day
    : today.toPlainYearMonth().toString() === month ? today.day : 1
  const focusedDay = focus && focus.selection === selected ? focus.day : initialDay

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, day: number) {
    if (!(event.key in arrowOffsets)) return
    event.preventDefault()
    buttons.current.get(day + arrowOffsets[event.key as keyof typeof arrowOffsets])?.focus()
  }

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: The calendar grid uses roving keyboard focus on date buttons.
    <table className="calendar-days" role="grid" aria-label={monthTitle(month)}>
      <thead><tr>{weekdays.map(([short, full]) =>
        <th key={short} scope="col" aria-label={full}>{short}</th>,
      )}</tr></thead>
      <tbody>{monthWeeks(month).map((week, index) =>
        // biome-ignore lint/suspicious/noArrayIndexKey: Week positions are fixed within the keyed month.
        <tr key={index}>{week.map((date, column) => {
          const columnKey = weekdays[column][0]
          if (!date) return <td key={columnKey} />
          const value = date.toString()
          const hasRecords = records?.has(value)
          const label = date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })
          return <td key={columnKey}>
            <CalendarDay
              ref={button => {
                if (button) buttons.current.set(date.day, button)
                else buttons.current.delete(date.day)
              }}
              day={date.day}
              id={`calendar-day-${value}`}
              label={`${label}, ${hasRecords === undefined ? 'сведения о тренировках не загружены' : hasRecords ? 'есть тренировки' : 'тренировок нет'}`}
              today={date.equals(today)}
              selected={value === selected}
              hasRecords={hasRecords}
              tabIndex={date.day === focusedDay ? 0 : -1}
              onFocus={() => setFocus({ selection: selected, day: date.day })}
              onKeyDown={event => moveFocus(event, date.day)}
              onClick={() => select(value)}
            />
          </td>
        })}</tr>,
      )}</tbody>
    </table>
  )
}

export function CalendarPage({ api, workoutApi, timeZone }: { api: CalendarApi; workoutApi: Pick<WorkoutApi, 'createWorkout'>; timeZone: string }) {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const client = useQueryClient()
  const today = Temporal.Now.plainDateISO(timeZone)
  const { month, day, normalized } = normalizeCalendarParams(params, today)
  const query = useCalendarMonth(api, month, timeZone)
  const previousRef = useRef<HTMLButtonElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const previous = adjacentMonth(month, -1)
  const next = adjacentMonth(month, 1)
  const days = query.data?.days
  const records = days && new Set(days.map(item => item.date))
  const workouts = days?.find(item => item.date === day)?.workouts ?? []
  const canonicalSearch = normalized.toString()
  const currentSearch = params.toString()
  const creation = useCreateWorkout(workoutApi, timeZone, `/calendar?${canonicalSearch}`, day)
  const view = useRef(client.getQueryData<CalendarView>(calendarViewQueryKey))

  useEffect(() => {
    if (currentSearch !== canonicalSearch) setParams(canonicalSearch, { replace: true, state: location.state })
  }, [currentSearch, canonicalSearch, setParams, location.state])

  useEffect(() => {
    const position = view.current
    if (!position) return
    if (position.search !== canonicalSearch) {
      view.current = undefined
      client.removeQueries({ queryKey: calendarViewQueryKey })
      return
    }
    if (position.workoutId && (query.isFetching || !days)) return
    const frame = window.requestAnimationFrame(() => {
      const row = document.getElementById(position.workoutId ? `calendar-workout-${position.workoutId}` : 'calendar-create-workout')
      const target = row ?? document.getElementById(`calendar-day-${day}`)
      target?.focus()
      view.current = undefined
      client.removeQueries({ queryKey: calendarViewQueryKey })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [canonicalSearch, client, day, days, query.isFetching])

  function changeMonth(value: string) {
    if (value === firstMonth) nextRef.current?.focus()
    if (value === lastMonth) previousRef.current?.focus()
    const updated = new URLSearchParams(normalized)
    updated.set('month', value)
    updated.delete('day')
    setParams(updated)
  }

  function selectDay(value: string) {
    if (day === value) return
    const updated = new URLSearchParams(normalized)
    updated.set('day', value)
    setParams(updated)
  }

  function openWorkout(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return
    event.preventDefault()
    client.setQueryData(calendarViewQueryKey, { search: canonicalSearch, workoutId: id } satisfies CalendarView)
    void navigate(`/workouts/${id}`, { state: { from: `/calendar?${canonicalSearch}` } })
  }

  const retry = <Button tone="text" onClick={() => void query.refetch()}>Повторить</Button>
  return <section className="calendar-page">
    <h1 className="fq-visually-hidden">Календарь</h1>
    {location.state?.deleted === true && <Notice tone="success">Тренировка удалена</Notice>}
    <div className="calendar-layout">
      <Card className="calendar-month-card" aria-label="Месяц">
        <CalendarMonthHeader month={monthTitle(month)} previousRef={previousRef} nextRef={nextRef}
          onPrevious={previous ? () => changeMonth(previous) : undefined}
          onNext={next ? () => changeMonth(next) : undefined} />
        <MonthGrid key={month} month={month} today={today} selected={day} records={records} select={selectDay} />
        <p className="calendar-legend">Точка под датой — есть тренировки.</p>
      </Card>
      <section className="calendar-results" aria-labelledby="calendar-results-title">
        <h2 id="calendar-results-title" className="fq-visually-hidden">{day ? dayTitle(Temporal.PlainDate.from(day)) : 'Тренировки дня'}</h2>
        {day && <Button id="calendar-create-workout" loadingLabel={creation.loadingLabel} onClick={creation.create}>{creation.retry ? 'Повторить создание' : 'Создать тренировку'}</Button>}
        {day && creation.message}
        {!days && query.isFetching && <ContentState state="loading" title="Загружаем месяц…" message="Данные появятся после загрузки." />}
        {!days && !query.isFetching && query.isError && <ContentState state="error" title="Не удалось загрузить месяц"
          message="Проверьте соединение и повторите." action={retry} />}
        {days && query.isFetching && <ContentState state="loading" title="Обновляем месяц…" message="Показанные записи остаются доступны." />}
        {days && query.isRefetchError && <ContentState state="refresh-error" title="Не удалось обновить месяц"
          message="Показанные записи остаются доступны." action={retry} />}
        {days && !days.length && !day && <ContentState state="empty" title="В этом месяце нет тренировок" message="Выберите день для записи тренировки." />}
        {!!days?.length && !day && <ContentState state="empty" title="Выберите день" message="Тренировки появятся здесь." />}
        {days && day && !workouts.length && <ContentState state="empty" title="В этот день нет тренировок" message="Запишите тренировку на выбранную дату." />}
        {!!workouts.length && <ul className="calendar-workouts" aria-label="Тренировки дня">
          {workouts.map(workout => <li key={workout.id}>
            <ListRow variant="link" id={`calendar-workout-${workout.id}`} href={`/workouts/${workout.id}`} title="Тренировка"
              metadata={<time dateTime={workout.startedAt}>{formatWorkoutTime(workout.startedAt, timeZone)}</time>}
              onClick={event => openWorkout(event, workout.id)} />
          </li>)}
        </ul>}
      </section>
    </div>
  </section>
}
