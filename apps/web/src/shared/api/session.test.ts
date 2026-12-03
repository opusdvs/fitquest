import { describe, expect, it, vi } from 'vitest'
import type { PendingSessionOperation, SessionCoordination } from './session-coordination'
import { createSessionController, type SessionTransport } from './session'

const denied = { status: 401, code: 'session_required' }
const firstProfile = { id: 'account-a', email: 'account-a@example.test', timeZone: 'UTC' }
const secondProfile = { id: 'account-b', email: 'account-b@example.test', timeZone: 'UTC' }

function token(sub = 'account-a', sid = 'session-a', version = 1) {
  const payload = btoa(JSON.stringify({ sub, sid, version })).replaceAll('=', '')
  return { accessToken: `header.${payload}.signature`, expiresAt: '2027-01-01T00:00:00Z' }
}

function createCoordinationGroup() {
  let pending: PendingSessionOperation | null = null
  let queue = Promise.resolve()
  const listeners = new Map<symbol, () => void>()

  function create(): SessionCoordination {
    const tab = Symbol()
    return {
      run(operation) {
        const task = queue.then(operation)
        queue = task.then(() => undefined, () => undefined)
        return task
      },
      readPending: () => pending,
      writePending: (value) => { pending = value },
      notifyChange() {
        for (const [other, listener] of listeners) {
          if (other !== tab) queueMicrotask(listener)
        }
      },
      subscribe(listener) {
        listeners.set(tab, listener)
        return () => { listeners.delete(tab) }
      },
    }
  }

  return { create, pending: () => pending }
}

function createTransport() {
  return {
    login: vi.fn<SessionTransport['login']>().mockResolvedValue(token()),
    refresh: vi.fn<SessionTransport['refresh']>().mockResolvedValue(token()),
    logout: vi.fn<SessionTransport['logout']>().mockResolvedValue(undefined),
    profile: vi.fn<SessionTransport['profile']>().mockResolvedValue(firstProfile),
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((settle) => { resolve = settle })
  return { promise, resolve }
}

describe('session controller', () => {
  it('restores only once and retries a failed profile read without rotating again', async () => {
    const transport = createTransport()
    transport.profile.mockRejectedValueOnce(new Error('offline'))
    const controller = createSessionController(transport, createCoordinationGroup().create())

    await Promise.all([controller.start(), controller.start()])
    expect(controller.getSnapshot().state).toBe('profile-error')

    await controller.retryProfile()
    expect(transport.refresh).toHaveBeenCalledTimes(1)
    expect(controller.getSnapshot().profile).toEqual(firstProfile)
  })

  it('combines concurrent 401 responses into one refresh and one retry per operation', async () => {
    const transport = createTransport()
    const old = token().accessToken
    const replacement = token('account-a', 'session-a', 2)
    transport.refresh.mockResolvedValueOnce(token()).mockResolvedValueOnce(replacement)
    const controller = createSessionController(transport, createCoordinationGroup().create())
    await controller.start()
    const request = vi.fn(async (value: string) => {
      if (value === old) throw denied
      return value
    })

    expect(await Promise.all([controller.authorized(request), controller.authorized(request)]))
      .toEqual([replacement.accessToken, replacement.accessToken])
    expect(transport.refresh).toHaveBeenCalledTimes(2)
    expect(request).toHaveBeenCalledTimes(4)
  })

  it('ends a session on the second 401 and never retries a non-401 response', async () => {
    const transport = createTransport()
    const reset = vi.fn()
    const controller = createSessionController(transport, createCoordinationGroup().create(), reset)
    await controller.start()
    const failed = vi.fn().mockRejectedValue({ status: 500 })
    await expect(controller.authorized(failed)).rejects.toEqual({ status: 500 })
    expect(failed).toHaveBeenCalledTimes(1)
    expect(transport.refresh).toHaveBeenCalledTimes(1)

    const request = vi.fn().mockRejectedValue(denied)
    await expect(controller.authorized(request)).rejects.toEqual(denied)
    expect(request).toHaveBeenCalledTimes(2)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(controller.getSnapshot().state).toBe('anonymous')
  })

  it('retains the refresh marker and blocks automatic refresh in other tabs after a lost response', async () => {
    const group = createCoordinationGroup()
    const transport = createTransport()
    transport.refresh.mockRejectedValueOnce(new Error('response lost'))
    const first = createSessionController(transport, group.create())
    const second = createSessionController(transport, group.create())

    await Promise.all([first.start(), second.start()])
    await vi.waitFor(() => {
      expect(first.getSnapshot().state).toBe('anonymous')
      expect(second.getSnapshot().state).toBe('anonymous')
    })
    expect(group.pending()).toBe('refresh')
    expect(transport.refresh).toHaveBeenCalledTimes(1)

    await second.login({ email: secondProfile.email, password: 'synthetic-password' })
    await vi.waitFor(() => expect(first.getSnapshot().state).toBe('authenticated'))
    expect(group.pending()).toBeNull()
    expect(second.getSnapshot().state).toBe('authenticated')
  })

  it('holds the session lock through the initial login profile read before a peer refresh', async () => {
    const group = createCoordinationGroup()
    const transport = createTransport()
    const first = createSessionController(transport, group.create())
    const second = createSessionController(transport, group.create())
    await Promise.all([first.start(), second.start()])
    transport.refresh.mockClear()
    const reply = deferred<typeof firstProfile>()
    transport.profile.mockImplementationOnce(() => reply.promise)

    const signingIn = first.login({ email: firstProfile.email, password: 'synthetic-password' })
    await vi.waitFor(() => expect(transport.profile).toHaveBeenCalledTimes(3))
    expect(transport.refresh).not.toHaveBeenCalled()
    expect(first.getSnapshot().state).toBe('checking')
    reply.resolve(firstProfile)
    await signingIn
    await vi.waitFor(() => expect(second.getSnapshot().state).toBe('authenticated'))
    expect(first.getSnapshot().profile).toEqual(firstProfile)
    expect(transport.refresh).toHaveBeenCalledTimes(1)
    first.dispose()
    second.dispose()
  })

  it('releases the login lock before refreshing a rejected initial profile read', async () => {
    const transport = createTransport()
    transport.profile.mockRejectedValueOnce(denied)
    const controller = createSessionController(transport, createCoordinationGroup().create())
    await controller.login({ email: firstProfile.email, password: 'synthetic-password' })
    expect(transport.refresh).toHaveBeenCalledTimes(1)
    expect(controller.getSnapshot().profile).toEqual(firstProfile)
    controller.dispose()
  })

  it('does not refresh twice when the initial login profile keeps returning 401', async () => {
    const transport = createTransport()
    transport.profile.mockRejectedValue(denied)
    const controller = createSessionController(transport, createCoordinationGroup().create())
    await controller.login({ email: firstProfile.email, password: 'synthetic-password' })
    expect(transport.refresh).toHaveBeenCalledTimes(1)
    expect(transport.profile).toHaveBeenCalledTimes(2)
    expect(controller.getSnapshot().state).toBe('anonymous')
    controller.dispose()
  })

  it('releases the login lock after a timed-out profile read and allows peer restore', async () => {
    const group = createCoordinationGroup()
    const transport = createTransport()
    const first = createSessionController(transport, group.create())
    const second = createSessionController(transport, group.create())
    await Promise.all([first.start(), second.start()])
    transport.refresh.mockClear()
    const timeout = new AbortController()
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
    transport.profile.mockImplementationOnce((_token, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }))
    try {
      const signingIn = first.login({ email: firstProfile.email, password: 'synthetic-password' })
      await vi.waitFor(() => expect(transport.profile).toHaveBeenCalledTimes(3))
      expect(transport.refresh).not.toHaveBeenCalled()
      timeout.abort(new DOMException('Timeout', 'TimeoutError'))
      await signingIn
      expect(first.getSnapshot().state).toBe('profile-error')
      await vi.waitFor(() => expect(second.getSnapshot().state).toBe('authenticated'))
      expect(transport.refresh).toHaveBeenCalledTimes(1)
      await first.retryProfile()
      expect(first.getSnapshot().state).toBe('authenticated')
    } finally {
      timeoutSpy.mockRestore()
      first.dispose()
      second.dispose()
    }
  })

  it('keeps logout pending after reload and lets a tab retry without restoring private data', async () => {
    const group = createCoordinationGroup()
    const transport = createTransport()
    const first = createSessionController(transport, group.create())
    await first.start()
    transport.logout.mockRejectedValueOnce(new Error('response lost'))
    const signingOut = first.logout()
    expect(first.getSnapshot()).toMatchObject({ state: 'logging-out', profile: undefined })
    await signingOut
    expect(group.pending()).toBe('logout')
    first.dispose()

    const reopened = createSessionController(transport, group.create())
    await reopened.start()
    expect(reopened.getSnapshot().state).toBe('logout-error')
    expect(transport.refresh).toHaveBeenCalledTimes(1)
    await reopened.logout()
    expect(reopened.getSnapshot().state).toBe('anonymous')
    expect(group.pending()).toBeNull()
  })

  it('serializes refresh requests from tabs sharing a cookie', async () => {
    const group = createCoordinationGroup()
    const transport = createTransport()
    const reply = deferred<ReturnType<typeof token>>()
    transport.refresh.mockImplementationOnce(() => reply.promise)
    const first = createSessionController(transport, group.create())
    const second = createSessionController(transport, group.create())

    const started = Promise.all([first.start(), second.start()])
    await vi.waitFor(() => expect(group.pending()).toBe('refresh'))
    expect(transport.refresh).toHaveBeenCalledTimes(1)

    reply.resolve(token())
    await started
    expect(transport.refresh).toHaveBeenCalledTimes(2)
    expect(first.getSnapshot().profile).toEqual(firstProfile)
    expect(second.getSnapshot().profile).toEqual(firstProfile)
  })

  it('does not replay a rejected request if the refresh belongs to another account', async () => {
    const transport = createTransport()
    const controller = createSessionController(transport, createCoordinationGroup().create())
    await controller.start()
    transport.refresh.mockResolvedValueOnce(token('account-b', 'session-b'))
    const request = vi.fn().mockRejectedValue(denied)

    await expect(controller.authorized(request)).rejects.toThrow('Сессия изменилась.')
    expect(request).toHaveBeenCalledTimes(1)
    expect(controller.getSnapshot().state).toBe('anonymous')
  })

  it('rejects late and canceled work after logout and prevents it from crossing into a new account', async () => {
    const transport = createTransport()
    const controller = createSessionController(transport, createCoordinationGroup().create())
    await controller.start()
    const late = deferred<string>()
    const request = vi.fn((_token: string, _signal: AbortSignal) => late.promise)
    const authorization = controller.authorized(request)
    const stale = expect(authorization).rejects.toMatchObject({ name: 'AbortError' })

    await controller.logout()
    transport.login.mockResolvedValueOnce(token('account-b', 'session-b'))
    transport.profile.mockResolvedValueOnce(secondProfile)
    await controller.login({ email: secondProfile.email, password: 'synthetic-password' })
    late.resolve('old data')
    await stale
    expect(request.mock.calls[0][1].aborted).toBe(true)
    expect(request).toHaveBeenCalledTimes(1)
    expect(controller.getSnapshot().profile).toEqual(secondProfile)
  })

  it('keeps a successfully saved time zone when an older profile read returns late', async () => {
    const transport = createTransport()
    const controller = createSessionController(transport, createCoordinationGroup().create())
    await controller.start()
    const response = deferred<typeof firstProfile>()
    transport.profile.mockImplementationOnce(() => response.promise)
    const check = controller.recheck()
    await vi.waitFor(() => expect(transport.profile).toHaveBeenCalledTimes(2))

    const updated = { ...firstProfile, timeZone: 'Europe/Moscow' }
    controller.updateProfile(updated)
    response.resolve(firstProfile)
    await check
    expect(controller.getSnapshot().profile).toEqual(updated)
  })
})
