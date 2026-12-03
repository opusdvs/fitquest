import { CoordinationUnavailable, type SessionCoordination } from './session-coordination'

export interface SessionProfile {
  id: string
  email: string
  timeZone: string
}

export interface SessionCredentials {
  email: string
  password: string
}

interface IssuedToken {
  accessToken: string
  expiresAt: string
}

export interface SessionTransport {
  login(credentials: SessionCredentials): Promise<IssuedToken>
  refresh(): Promise<IssuedToken>
  logout(): Promise<void>
  profile(token: string, signal: AbortSignal): Promise<SessionProfile>
}

type SessionState =
  | 'checking'
  | 'anonymous'
  | 'authenticated'
  | 'profile-error'
  | 'logging-out'
  | 'logout-error'
  | 'unsupported'

export interface SessionSnapshot {
  state: SessionState
  generation: number
  profile?: SessionProfile
  message?: string
  refreshing?: boolean
}

interface AccessToken {
  value: string
  accountId: string
  sessionId: string
}

function decodeToken(value: string): AccessToken {
  const segments = value.split('.')
  if (segments.length === 3 && segments[1]) {
    const payload = segments[1].replaceAll('-', '+').replaceAll('_', '/')
    try {
      const claims: unknown = JSON.parse(atob(payload))
      if (
        claims && typeof claims === 'object' &&
        'sub' in claims && typeof claims.sub === 'string' && claims.sub &&
        'sid' in claims && typeof claims.sid === 'string' && claims.sid
      ) {
        // Used only to pin operations to the same account and session. The API validates the token.
        return { value, accountId: claims.sub, sessionId: claims.sid }
      }
    } catch {
      // Invalid responses follow the same recovery path as a lost refresh response.
    }
  }
  throw new Error('Не удалось подтвердить сессию.')
}

function isSessionRequired(error: unknown): boolean {
  return Boolean(
    error && typeof error === 'object' &&
    'status' in error && error.status === 401 &&
    'code' in error && error.code === 'session_required',
  )
}

class PendingOperation extends Error {
  constructor(readonly operation: 'refresh' | 'logout') {
    super('Обнаружена незавершённая операция с сессией.')
  }
}

const reenterMessage = 'Не удалось восстановить сессию. Войдите снова.'
const retryLogoutMessage = 'Не удалось подтвердить выход. Повторите выход.'
const profileErrorMessage = 'Не удалось загрузить профиль.'

export function createSessionController(
  transport: SessionTransport,
  coordination: SessionCoordination,
  onReset?: () => void,
) {
  let snapshot: SessionSnapshot = { state: 'checking', generation: 0 }
  let access: AccessToken | undefined
  let lifetime = new AbortController()
  let profileVersion = 0
  let startTask: Promise<void> | undefined
  let restoreTask: Promise<void> | undefined
  let checkTask: Promise<void> | undefined
  let logoutTask: Promise<void> | undefined
  let pendingRefresh: { generation: number; task: Promise<AccessToken> } | undefined
  let unsubscribe: (() => void) | undefined
  let disposed = false
  const listeners = new Set<() => void>()

  function publish(state: SessionState, profile?: SessionProfile, message?: string) {
    snapshot = { state, profile, message, generation: snapshot.generation, refreshing: snapshot.refreshing }
    for (const listener of listeners) listener()
  }

  function reset(state: SessionState, message?: string) {
    lifetime.abort()
    lifetime = new AbortController()
    access = undefined
    restoreTask = undefined
    checkTask = undefined
    profileVersion += 1
    snapshot = { state, generation: snapshot.generation + 1 }
    onReset?.()
    publish(state, undefined, message)
  }

  function requireCurrent(generation: number) {
    if (generation !== snapshot.generation) {
      throw new DOMException('Сессия изменилась.', 'AbortError')
    }
  }

  function applyRefreshFailure(error: unknown, generation: number, restoring: boolean) {
    if (generation !== snapshot.generation) return
    if (error instanceof CoordinationUnavailable) {
      reset('unsupported', error.message)
    } else if (error instanceof PendingOperation && error.operation === 'logout') {
      reset('logout-error', retryLogoutMessage)
    } else {
      reset('anonymous', restoring && isSessionRequired(error) ? undefined : reenterMessage)
    }
  }

  function refresh(generation: number, previous?: AccessToken) {
    if (pendingRefresh?.generation === generation) return pendingRefresh.task

    if (previous) {
      snapshot = { ...snapshot, refreshing: true }
      for (const listener of listeners) listener()
    }

    const task = coordination.run(async () => {
      requireCurrent(generation)
      const pending = await coordination.readPending()
      requireCurrent(generation)
      if (pending) throw new PendingOperation(pending)

      await coordination.writePending('refresh')
      if (generation !== snapshot.generation) {
        await coordination.writePending(null)
        requireCurrent(generation)
      }
      let next: AccessToken
      try {
        next = decodeToken((await transport.refresh()).accessToken)
      } catch (error) {
        if (isSessionRequired(error)) {
          await coordination.writePending(null)
          if (previous) coordination.notifyChange()
        } else {
          coordination.notifyChange()
        }
        throw error
      }
      await coordination.writePending(null)
      requireCurrent(generation)

      if (previous && (
        next.accountId !== previous.accountId || next.sessionId !== previous.sessionId
      )) {
        throw new Error('Сессия изменилась.')
      }
      access = next
      return next
    }).catch((error: unknown) => {
      applyRefreshFailure(error, generation, !previous)
      throw error
    })

    pendingRefresh = { generation, task }
    const clear = () => {
      if (pendingRefresh?.task === task) {
        pendingRefresh = undefined
        if (generation === snapshot.generation && snapshot.refreshing) {
          snapshot = { ...snapshot, refreshing: false }
          for (const listener of listeners) listener()
        }
      }
    }
    void task.then(clear, clear)
    return task
  }

  async function authorized<T>(
    operation: (token: string, signal: AbortSignal) => Promise<T>,
    callerSignal?: AbortSignal,
  ): Promise<T> {
    const original = access
    if (!original) throw new DOMException('Нет действующей сессии.', 'AbortError')
    const { generation } = snapshot
    const signal = callerSignal
      ? AbortSignal.any([lifetime.signal, callerSignal])
      : lifetime.signal

    function checkCurrent() {
      signal.throwIfAborted()
      requireCurrent(generation)
      if (access?.accountId !== original?.accountId || access?.sessionId !== original?.sessionId) {
        throw new DOMException('Сессия изменилась.', 'AbortError')
      }
    }

    async function send(token: AccessToken) {
      checkCurrent()
      const result = await operation(token.value, signal)
      checkCurrent()
      return result
    }

    try {
      return await send(original)
    } catch (error) {
      checkCurrent()
      if (!isSessionRequired(error)) throw error
    }

    const current = access
    const next = current && current !== original ? current : await refresh(generation, original)
    try {
      return await send(next)
    } catch (error) {
      checkCurrent()
      if (isSessionRequired(error)) {
        reset('anonymous', reenterMessage)
      }
      throw error
    }
  }

  function recheck() {
    if (!access || disposed) return Promise.resolve()
    if (checkTask) return checkTask

    const { generation, profile } = snapshot
    const version = profileVersion
    if (!profile) publish('checking')

    const task = coordination.run(async () => {
      requireCurrent(generation)
      const pending = await coordination.readPending()
      requireCurrent(generation)
      if (pending) throw new PendingOperation(pending)
    }).catch((error: unknown) => {
      applyRefreshFailure(error, generation, false)
      throw error
    }).then(() => {
      requireCurrent(generation)
      return authorized((token, signal) => transport.profile(token, signal))
    }).then((verified) => {
      if (generation !== snapshot.generation || version !== profileVersion) return
      if (verified.id !== access?.accountId) {
        reset('anonymous', reenterMessage)
        return
      }
      publish('authenticated', verified)
    }).catch(() => {
      if (generation !== snapshot.generation || version !== profileVersion) return
      if (profile) publish('authenticated', profile, profileErrorMessage)
      else publish('profile-error', undefined, profileErrorMessage)
    })
    checkTask = task
    void task.then(() => {
      if (checkTask === task) checkTask = undefined
    })
    return task
  }

  function restore() {
    if (restoreTask) return restoreTask
    const { generation } = snapshot
    const task = refresh(generation).then(
      () => generation === snapshot.generation ? recheck() : undefined,
      () => undefined,
    )
    restoreTask = task
    void task.then(() => {
      if (restoreTask === task) restoreTask = undefined
    })
    return task
  }

  function start() {
    if (disposed) return Promise.resolve()
    if (startTask) return startTask
    try {
      unsubscribe = coordination.subscribe(() => {
        if (logoutTask || disposed) return
        reset('checking')
        void restore()
      })
      startTask = restore()
    } catch (error) {
      applyRefreshFailure(error, snapshot.generation, true)
      startTask = Promise.resolve()
    }
    return startTask
  }

  async function login(credentials: SessionCredentials) {
    let generation: number | undefined
    try {
      await coordination.run(async () => {
        if (disposed || logoutTask) throw new DOMException('Вход отменён.', 'AbortError')
        if (await coordination.readPending() === 'logout') {
          throw new PendingOperation('logout')
        }
        if (disposed || logoutTask) throw new DOMException('Вход отменён.', 'AbortError')
        const next = decodeToken((await transport.login(credentials)).accessToken)
        await coordination.writePending(null)
        if (disposed || logoutTask) return
        reset('checking')
        generation = snapshot.generation
        access = next
        coordination.notifyChange()
      })
    } catch (error) {
      if (error instanceof CoordinationUnavailable || error instanceof PendingOperation) {
        applyRefreshFailure(error, snapshot.generation, false)
      }
      throw error
    }
    if (generation === snapshot.generation) await recheck()
  }

  function logout() {
    if (disposed) return Promise.resolve()
    if (logoutTask) return logoutTask
    const retry = snapshot.state === 'logout-error'
    reset('logging-out')
    const { generation } = snapshot
    const task = coordination.run(async () => {
      requireCurrent(generation)
      if (retry && await coordination.readPending() !== 'logout') return
      requireCurrent(generation)
      await coordination.writePending('logout')
      requireCurrent(generation)
      coordination.notifyChange()
      await transport.logout()
      await coordination.writePending(null)
      coordination.notifyChange()
    }).then(() => {
      if (generation === snapshot.generation) publish('anonymous')
    }).catch((error: unknown) => {
      if (generation !== snapshot.generation) return
      if (error instanceof CoordinationUnavailable) publish('unsupported', undefined, error.message)
      else publish('logout-error', undefined, retryLogoutMessage)
    })
    logoutTask = task
    void task.then(() => {
      if (logoutTask === task) logoutTask = undefined
    })
    return task
  }

  return {
    start,
    login,
    logout,
    authorized,
    recheck,
    retryProfile: recheck,
    updateProfile(profile: SessionProfile) {
      if (snapshot.state !== 'authenticated' || profile.id !== access?.accountId) return
      profileVersion += 1
      publish('authenticated', profile)
    },
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose() {
      disposed = true
      unsubscribe?.()
      listeners.clear()
      reset('anonymous')
    },
  }
}
