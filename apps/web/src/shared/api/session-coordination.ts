export type PendingSessionOperation = 'refresh' | 'logout'

export interface SessionCoordination {
  run<T>(operation: () => Promise<T>): Promise<T>
  readPending(): Promise<PendingSessionOperation | null>
  writePending(value: PendingSessionOperation | null): Promise<void>
  notifyChange(): void
  subscribe(listener: () => void): () => void
}

export class CoordinationUnavailable extends Error {
  constructor() {
    super('Для входа нужен браузер с поддержкой координации вкладок.')
  }
}

const lockName = 'fitquest:session'
const legacyStorageKey = 'fitquest:session-pending'
const databaseName = 'fitquest-session'
const storeName = 'coordination'
const pendingKey = 'pending'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    let blocked = false
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName)
    }
    request.onerror = () => reject(new CoordinationUnavailable())
    request.onblocked = () => {
      blocked = true
      reject(new CoordinationUnavailable())
    }
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
  })
}

async function withDatabase<T>(operation: (database: IDBDatabase) => Promise<T>): Promise<T> {
  let database: IDBDatabase | undefined
  try {
    database = await openDatabase()
    return await operation(database)
  } catch {
    throw new CoordinationUnavailable()
  } finally {
    database?.close()
  }
}

function readMarker(database: IDBDatabase): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readonly')
    const request = transaction.objectStore(storeName).get(pendingKey)
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(new CoordinationUnavailable())
  })
}

function writeMarker(database: IDBDatabase, value: PendingSessionOperation | null): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite', { durability: 'strict' })
    transaction.objectStore(storeName).put(value, pendingKey)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(new CoordinationUnavailable())
  })
}

function validateMarker(value: unknown): PendingSessionOperation | null {
  if (value === null || value === 'refresh' || value === 'logout') return value
  throw new CoordinationUnavailable()
}

// Called under the same exclusive Web Lock as all session operations. A stored
// null is deliberately distinct from a missing record: migration runs only once.
async function migrateLegacyMarker() {
  await withDatabase(async database => {
    const marker = await readMarker(database)
    if (marker !== undefined) {
      validateMarker(marker)
      return
    }
    const legacy = validateMarker(localStorage.getItem(legacyStorageKey))
    await writeMarker(database, legacy)
    localStorage.removeItem(legacyStorageKey)
  })
}

export function createBrowserCoordination(): SessionCoordination {
  let channel: BroadcastChannel | undefined

  function requireSupport() {
    if (!navigator.locks || typeof BroadcastChannel !== 'function' || typeof indexedDB === 'undefined') {
      throw new CoordinationUnavailable()
    }
  }

  return {
    async run(operation) {
      requireSupport()
      return navigator.locks.request(lockName, { mode: 'exclusive' }, async () => {
        await migrateLegacyMarker()
        return operation()
      })
    },
    async readPending() {
      return withDatabase(async database => validateMarker(await readMarker(database)))
    },
    async writePending(value) {
      await withDatabase(database => writeMarker(database, value))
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
