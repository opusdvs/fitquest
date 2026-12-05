import { Temporal } from '@js-temporal/polyfill'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { calendarQueryKey, type CalendarApi, type WorkoutApi } from '../../entities/workout'
import type { CalendarMonth } from '../../shared/api'
import { CalendarPage } from '.'
import { adjacentMonth, monthTitle, monthWeeks, normalizeCalendarParams } from './model'

const firstId = '00000000-0000-0000-0000-000000000001'
const secondId = '00000000-0000-0000-0000-000000000002'
const timeZone = 'Europe/Vilnius'
const october: CalendarMonth = {
  month: '2026-10', timeZone,
  days: [{ date: '2026-10-25', workouts: [
    { id: firstId, startedAt: '2026-10-25T00:30:00Z' },
    { id: secondId, startedAt: '2026-10-25T01:30:00Z' },
  ] }],
}
const empty = (month: string, zone = timeZone): CalendarMonth => ({ month, timeZone: zone, days: [] })

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function renderCalendar(path = '/calendar?month=2026-10&day=2026-10-25', getCalendarMonth?: CalendarApi['getCalendarMonth'], zone = timeZone, createWorkout: WorkoutApi['createWorkout'] = vi.fn(async body => ({ ...body, id: firstId, exercises: [] }))) {
  const api: CalendarApi = { getCalendarMonth: getCalendarMonth ?? vi.fn(async month => month === october.month ? october : empty(month)) }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([
    { path: '/calendar', element: <CalendarPage api={api} workoutApi={{ createWorkout }} timeZone={zone} /> },
    { path: '/workouts/:workoutId', element: <h1>Тренировка</h1> },
  ], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
  return { api, router, client, createWorkout }
}

function dateButton(day: number) {
  return within(screen.getByRole('grid')).getByRole('button', { name: new RegExp(`\\b${day} октября`) })
}

describe('calendar dates', () => {
  it('uses the profile-local date for fallback and rejects impossible or out-of-month dates', () => {
    const today = Temporal.Instant.from('2026-09-30T21:00:00Z').toZonedDateTimeISO(timeZone).toPlainDate()
    for (const month of ['', '2026-13', '0000-01', '2026-2', '10000-01']) {
      expect(normalizeCalendarParams(new URLSearchParams({ month, day: '2026-09-30' }), today))
        .toMatchObject({ month: '2026-10', day: undefined })
    }
    expect(normalizeCalendarParams(new URLSearchParams('month=2026-02&day=2026-02-29'), today).day).toBeUndefined()
    expect(normalizeCalendarParams(new URLSearchParams('month=2028-02&day=2028-02-29'), today).day).toBe('2028-02-29')
    expect(normalizeCalendarParams(new URLSearchParams('month=2026-10&day=2026-10-01&day=2026-10-02'), today).normalized.getAll('day')).toEqual(['2026-10-01'])
  })

  it('builds Monday-first four-, five- and six-week grids and handles both contract boundaries', () => {
    expect(monthWeeks('2021-02')).toHaveLength(4)
    expect(monthWeeks('2026-10')).toHaveLength(5)
    expect(monthWeeks('2026-08')).toHaveLength(6)
    expect(monthWeeks('2026-10')[0].map(day => day?.day ?? null)).toEqual([null, null, null, 1, 2, 3, 4])
    expect(monthWeeks('2028-02').flat().filter(Boolean)).toHaveLength(29)
    expect(monthTitle('0001-01')).toBe('Январь 0001')
    expect(adjacentMonth('0001-01', -1)).toBeUndefined()
    expect(adjacentMonth('9999-12', 1)).toBeUndefined()
    expect(adjacentMonth('2026-12', 1)).toBe('2027-01')
  })
})

describe('calendar page', () => {
  it('selects the profile-local today on first opening without query parameters', async () => {
    vi.setSystemTime(new Date('2026-09-30T21:00:00Z'))
    const { router } = renderCalendar('/calendar')
    await waitFor(() => expect(router.state.location.search).toBe('?month=2026-10&day=2026-10-01'))
    expect(dateButton(1).getAttribute('aria-current')).toBe('date')
    expect(dateButton(1).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Создать тренировку' })).toBeTruthy()
  })

  it.each([
    ['2026-10-25', '2026-10-25T00:30:00Z'],
    ['2026-10-24', '2026-10-24T00:30:00Z'],
    ['2026-03-29', '2026-03-29T01:30:00Z'],
    ['2026-11-01', '2026-11-01T01:30:00Z'],
  ])('creates a workout for selected day %s', async (day, startedAt) => {
    vi.setSystemTime(new Date('2026-12-03T01:30:00Z'))
    const search = `month=${day.slice(0, 7)}&day=${day}`
    const { router, createWorkout } = renderCalendar(`/calendar?${search}`)
    fireEvent.click(screen.getByRole('button', { name: 'Создать тренировку' }))
    expect(await screen.findByRole('heading', { name: 'Тренировка' })).toBeTruthy()
    expect(createWorkout).toHaveBeenCalledExactlyOnceWith({ startedAt, exercises: [] })
    expect(router.state.location.pathname).toBe(`/workouts/${firstId}`)
    expect(router.state.location.state).toEqual({ from: `/calendar?${search}` })
    await act(async () => { await router.navigate(-1) })
    expect(router.state.location.search).toBe(`?${search}`)
  })

  it('does not navigate after creation finishes for a previously selected day', async () => {
    let finish!: (value: Awaited<ReturnType<WorkoutApi['createWorkout']>>) => void
    const createWorkout = vi.fn<WorkoutApi['createWorkout']>(() => new Promise(resolve => { finish = resolve }))
    const { router } = renderCalendar(undefined, undefined, timeZone, createWorkout)
    fireEvent.click(screen.getByRole('button', { name: 'Создать тренировку' }))
    await waitFor(() => expect(createWorkout).toHaveBeenCalledTimes(1))
    fireEvent.click(dateButton(24))
    await waitFor(() => expect(router.state.location.search).toContain('day=2026-10-24'))
    await act(async () => { finish({ id: firstId, startedAt: '2026-10-25T00:30:00Z', exercises: [] }) })
    expect(router.state.location.pathname).toBe('/calendar')
  })

  it('does not send a workout on a date skipped in the profile time zone', async () => {
    const { createWorkout } = renderCalendar('/calendar?month=2011-12&day=2011-12-30', undefined, 'Pacific/Apia')
    fireEvent.click(screen.getByRole('button', { name: 'Создать тренировку' }))
    await screen.findByText('Не удалось определить время начала тренировки. Выберите другой день.')
    expect(createWorkout).not.toHaveBeenCalled()
  })

  it('requires a selected day before starting a workout', () => {
    renderCalendar('/calendar?month=2026-10')
    expect(screen.queryByRole('button', { name: 'Создать тренировку' })).toBeNull()
  })

  it('shows distinct links even with identical local times and passes the precise return URL', async () => {
    const { router, api } = renderCalendar()
    const list = await screen.findByRole('list', { name: 'Тренировки дня' })
    const links = within(list).getAllByRole('link')
    expect(links.map(link => link.getAttribute('href'))).toEqual([`/workouts/${firstId}`, `/workouts/${secondId}`])
    expect(within(list).getAllByText('03:30')).toHaveLength(2)
    expect(dateButton(25).getAttribute('aria-pressed')).toBe('true')
    expect(dateButton(25).getAttribute('aria-label')).toContain('есть тренировки')
    expect(api.getCalendarMonth).toHaveBeenCalledWith('2026-10', expect.any(AbortSignal))
    fireEvent.click(links[0])
    await screen.findByRole('heading', { name: 'Тренировка' })
    expect(router.state.location.state).toEqual({ from: '/calendar?month=2026-10&day=2026-10-25' })
    await act(async () => { await router.navigate(-1) })
    await screen.findByRole('list', { name: 'Тренировки дня' })
    expect(router.state.location.search).toBe('?month=2026-10&day=2026-10-25')
    await waitFor(() => expect(document.activeElement?.getAttribute('href')).toBe(`/workouts/${firstId}`))
  })

  it('moves roving focus without selection, selects a day and restores it with browser history', async () => {
    const { router } = renderCalendar()
    await screen.findByRole('list', { name: 'Тренировки дня' })
    const selected = dateButton(25)
    act(() => selected.focus())
    fireEvent.keyDown(selected, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(dateButton(24))
    expect(dateButton(24).tabIndex).toBe(0)
    expect(selected.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(dateButton(24))
    await screen.findByText('В этот день нет тренировок')
    expect(router.state.location.search).toContain('day=2026-10-24')
    fireEvent.click(screen.getByRole('button', { name: 'Следующий месяц' }))
    await screen.findByText('В этом месяце нет тренировок')
    expect(router.state.location.search).toBe('?month=2026-11')
    await act(async () => { await router.navigate(-1) })
    await screen.findByText('В этот день нет тренировок')
    expect(dateButton(24).getAttribute('aria-pressed')).toBe('true')
    expect(within(screen.getByRole('grid')).getAllByRole('button').filter(button => button.tabIndex === 0)).toHaveLength(1)
    await act(async () => { await router.navigate(1) })
    await screen.findByText('В этом месяце нет тренировок')
    expect(router.state.location.search).toBe('?month=2026-11')
  })

  it('normalizes URL using profile time and leaves today unselected', async () => {
    vi.setSystemTime(new Date('2026-09-30T21:00:00Z'))
    const { router } = renderCalendar('/calendar?month=bad&day=2026-09-30')
    await screen.findByText('Выберите день')
    expect(router.state.location.search).toBe('?month=2026-10')
    expect(dateButton(1).getAttribute('aria-current')).toBe('date')
    expect(dateButton(1).getAttribute('aria-pressed')).toBe('false')
  })

  it('keeps the grid available on first read error and retries the same month', async () => {
    const getMonth = vi.fn<CalendarApi['getCalendarMonth']>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(october)
    renderCalendar(undefined, getMonth)
    await screen.findByText('Не удалось загрузить месяц')
    expect(dateButton(25).getAttribute('aria-label')).toContain('не загружены')
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    await screen.findByRole('list', { name: 'Тренировки дня' })
    expect(getMonth).toHaveBeenCalledTimes(2)
  })

  it('keeps cached matching month on refetch failure and rejects a response for the wrong timezone', async () => {
    const getMonth = vi.fn<CalendarApi['getCalendarMonth']>()
      .mockResolvedValueOnce({ ...october, timeZone: 'UTC' })
      .mockResolvedValueOnce(october)
      .mockRejectedValueOnce(new Error('network'))
    const { client } = renderCalendar(undefined, getMonth)
    await screen.findByText('Не удалось загрузить месяц')
    expect(screen.queryByRole('list', { name: 'Тренировки дня' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    await screen.findByRole('list', { name: 'Тренировки дня' })
    await act(async () => { await client.invalidateQueries({ queryKey: calendarQueryKey }) })
    await screen.findByText('Не удалось обновить месяц')
    expect(screen.getAllByText('03:30')).toHaveLength(2)
  })

  it('cancels the previous month request and does not show its late response', async () => {
    let resolve!: (value: CalendarMonth) => void
    const getMonth = vi.fn<CalendarApi['getCalendarMonth']>()
      .mockImplementationOnce(() => new Promise(result => { resolve = result }))
      .mockResolvedValueOnce(empty('2026-11'))
    renderCalendar(undefined, getMonth)
    await waitFor(() => expect(getMonth).toHaveBeenCalledTimes(1))
    const signal = getMonth.mock.calls[0][1]
    fireEvent.click(screen.getByRole('button', { name: 'Следующий месяц' }))
    await screen.findByText('В этом месяце нет тренировок')
    expect(signal?.aborted).toBe(true)
    await act(async () => { resolve(october) })
    expect(screen.queryByText('03:30')).toBeNull()
    expect(screen.getByRole('grid', { name: 'Ноябрь 2026' })).toBeTruthy()
  })

  it('hides previously cached data when a read confirms a different timezone', async () => {
    const getMonth = vi.fn<CalendarApi['getCalendarMonth']>()
      .mockResolvedValueOnce(october)
      .mockResolvedValueOnce({ ...october, timeZone: 'UTC' })
      .mockRejectedValueOnce(new Error('network'))
    const { client } = renderCalendar(undefined, getMonth)
    await screen.findByRole('list', { name: 'Тренировки дня' })
    const novemberKey = [...calendarQueryKey, '2026-11', timeZone]
    const otherZoneKey = [...calendarQueryKey, '2026-11', 'UTC']
    client.setQueryData(novemberKey, empty('2026-11'))
    client.setQueryData(otherZoneKey, empty('2026-11', 'UTC'))
    await act(async () => { await client.invalidateQueries({ queryKey: calendarQueryKey }) })
    await screen.findByText('Не удалось загрузить месяц')
    expect(client.getQueryData(novemberKey)).toBeNull()
    expect(client.getQueryData(otherZoneKey)).toEqual(empty('2026-11', 'UTC'))
    expect(screen.queryByRole('list', { name: 'Тренировки дня' })).toBeNull()
    expect(dateButton(25).getAttribute('aria-label')).toContain('не загружены')
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    await screen.findByText('Не удалось загрузить месяц')
    expect(screen.queryByRole('list', { name: 'Тренировки дня' })).toBeNull()
  })

  it('disables the correct direction and keeps focus on the other button at a bound', async () => {
    const getMonth = vi.fn<CalendarApi['getCalendarMonth']>(async month => empty(month))
    const { router } = renderCalendar('/calendar?month=0001-02', getMonth)
    await screen.findByText('В этом месяце нет тренировок')
    const previous = screen.getByRole<HTMLButtonElement>('button', { name: 'Предыдущий месяц' })
    const next = screen.getByRole<HTMLButtonElement>('button', { name: 'Следующий месяц' })
    fireEvent.click(previous)
    await screen.findByRole('grid', { name: 'Январь 0001' })
    expect(previous.disabled).toBe(true)
    expect(document.activeElement).toBe(next)
    await act(async () => { await router.navigate('/calendar?month=9999-12') })
    await screen.findByRole('grid', { name: 'Декабрь 9999' })
    expect(next.disabled).toBe(true)
  })
})
