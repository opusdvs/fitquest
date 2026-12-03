export type PendingSessionOperation = 'refresh' | 'logout'

export interface SessionCoordination {
  run<T>(operation: () => Promise<T>): Promise<T>
  readPending(): PendingSessionOperation | null
  writePending(value: PendingSessionOperation | null): void
  notifyChange(): void
  subscribe(listener: () => void): () => void
}

export class CoordinationUnavailable extends Error {
  constructor() {
    super('Для входа нужен браузер с поддержкой координации вкладок.')
  }
}

const lockName = 'fitquest:session'
const storageKey = 'fitquest:session-pending'

export function createBrowserCoordination(): SessionCoordination {
  let channel: BroadcastChannel | undefined

  function requireSupport() {
    if (!navigator.locks || typeof BroadcastChannel !== 'function') {
      throw new CoordinationUnavailable()
    }
  }

  return {
    async run(operation) {
      requireSupport()
      return navigator.locks.request(lockName, { mode: 'exclusive' }, operation)
    },
    readPending() {
      try {
        const value = localStorage.getItem(storageKey)
        return value === 'refresh' || value === 'logout' ? value : null
      } catch {
        throw new CoordinationUnavailable()
      }
    },
    writePending(value) {
      try {
        if (value) localStorage.setItem(storageKey, value)
        else localStorage.removeItem(storageKey)
      } catch {
        throw new CoordinationUnavailable()
      }
    },
    notifyChange() {
      channel?.postMessage('changed')
    },
    subscribe(listener) {
      requireSupport()
      try {
        channel ??= new BroadcastChannel(lockName)
      } catch {
        throw new CoordinationUnavailable()
      }
      const connection = channel
      const onMessage = (event: MessageEvent<unknown>) => {
        if (event.data === 'changed') listener()
      }
      connection.addEventListener('message', onMessage)
      return () => {
        connection.removeEventListener('message', onMessage)
        connection.close()
        if (channel === connection) channel = undefined
      }
    },
  }
}
