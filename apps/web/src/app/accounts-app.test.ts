import { describe, expect, it, vi } from 'vitest'
import { calendarQueryKey } from '../entities/workout'
import { workoutApi } from '../shared/api'
import type { SessionTransport } from '../shared/api/session'
import type { PendingSessionOperation, SessionCoordination } from '../shared/api/session-coordination'
import { createAccountsRuntime } from './accounts-app'

function token(id: string) {
  return { accessToken: `header.${btoa(JSON.stringify({ sub: id, sid: id }))}.signature`, expiresAt: '2027-01-01T00:00:00Z' }
}

describe('account runtime', () => {
  it('replaces and clears the query and mutation cache on logout and next login', async () => {
    let profile = { id: 'a', email: 'a@example.test', timeZone: 'UTC' }
    const transport: SessionTransport = {
      refresh: async () => token(profile.id),
      login: async () => token(profile.id),
      profile: async () => profile,
      logout: async () => {},
    }
    let pending: PendingSessionOperation | null = null
    const coordination: SessionCoordination = {
      run: (operation) => operation(),
      readPending: () => pending,
      writePending: (value) => { pending = value },
      notifyChange: () => {},
      subscribe: () => () => {},
    }
    const runtime = createAccountsRuntime(transport, coordination)
    await runtime.session.start()
    const oldCache = runtime.getQueryClient()
    oldCache.setQueryData(['private'], { owner: 'a' })
    const monthKey = [...calendarQueryKey, '2026-10', 'UTC']
    oldCache.setQueryData(monthKey, { month: '2026-10', timeZone: 'UTC', days: [] })
    runtime.session.updateProfile({ ...profile, timeZone: 'Europe/Vilnius' })
    expect(oldCache.getQueryState(monthKey)?.isInvalidated).toBe(true)
    oldCache.getMutationCache().build(oldCache, { mutationKey: ['private'] })
    await runtime.session.logout()
    expect(oldCache.getQueryCache().getAll()).toEqual([])
    expect(oldCache.getMutationCache().getAll()).toEqual([])
    expect(runtime.getQueryClient()).not.toBe(oldCache)
    profile = { id: 'b', email: 'b@example.test', timeZone: 'Europe/Vilnius' }
    await runtime.session.login({ email: profile.email, password: 'synthetic-password' })
    expect(runtime.getQueryClient().getQueryData(['private'])).toBeUndefined()
    expect(runtime.getQueryClient().getQueryData(monthKey)).toBeUndefined()
    expect(runtime.getQueryClient().getQueryData(['profile'])).toEqual(profile)
    runtime.session.dispose()
  })

  it('reads the calendar through the current session and rechecks a changed server timezone', async () => {
    let profile = { id: 'a', email: 'a@example.test', timeZone: 'UTC' }
    const transport: SessionTransport = {
      refresh: async () => token(profile.id),
      login: async () => token(profile.id),
      profile: async () => profile,
      logout: async () => {},
    }
    const coordination: SessionCoordination = {
      run: (operation) => operation(),
      readPending: () => null,
      writePending: () => {},
      notifyChange: () => {},
      subscribe: () => () => {},
    }
    const runtime = createAccountsRuntime(transport, coordination)
    const getMonth = vi.spyOn(workoutApi, 'getCalendarMonth').mockImplementation(async month => ({ month, timeZone: profile.timeZone, days: [] }))
    try {
      await runtime.session.start()
      profile = { ...profile, timeZone: 'Europe/Vilnius' }
      expect(await runtime.calendar.getCalendarMonth('2026-10')).toEqual({ month: '2026-10', timeZone: profile.timeZone, days: [] })
      expect(getMonth).toHaveBeenCalledWith('2026-10', token(profile.id).accessToken, expect.any(AbortSignal))
      expect(runtime.session.getSnapshot().profile).toEqual(profile)
    } finally {
      getMonth.mockRestore()
      runtime.session.dispose()
    }
  })
})
