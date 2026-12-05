export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = Exclude<ThemePreference, 'system'>

export const themeStorageKey = 'fitquest.theme'

function normalizePreference(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system'
}

export function createThemeStore(browser: Window) {
  const media = browser.matchMedia?.('(prefers-color-scheme: dark)')
  const listeners = new Set<() => void>()
  let preference: ThemePreference = 'system'

  function readPreference() {
    try {
      return normalizePreference(browser.localStorage.getItem(themeStorageKey))
    } catch {
      return preference
    }
  }

  function applyTheme(next: ThemePreference) {
    const resolved: ResolvedTheme = next === 'system' ? media?.matches ? 'dark' : 'light' : next
    const root = browser.document.documentElement
    root.dataset.themeMode = next
    root.dataset.theme = resolved
    if (next === preference) return
    preference = next
    for (const listener of listeners) listener()
  }

  function changePreference(next: ThemePreference) {
    applyTheme(next)
    try {
      browser.localStorage.setItem(themeStorageKey, next)
    } catch {
      // The current page remains fully usable when storage is unavailable.
    }
  }

  function onMediaChange() {
    if (preference === 'system') applyTheme(preference)
  }

  function onStorage(event: StorageEvent) {
    // A null key means localStorage.clear(). Ignore sessionStorage events.
    if (event.key !== themeStorageKey && event.key !== null) return
    try {
      if (event.storageArea !== browser.localStorage) return
    } catch {
      return
    }
    applyTheme(readPreference())
  }

  media?.addEventListener('change', onMediaChange)
  browser.addEventListener('storage', onStorage)
  applyTheme(readPreference())

  return {
    getSnapshot: () => preference,
    setPreference: changePreference,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    dispose() {
      listeners.clear()
      media?.removeEventListener('change', onMediaChange)
      browser.removeEventListener('storage', onStorage)
    },
  }
}

