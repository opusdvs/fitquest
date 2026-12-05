import { useSyncExternalStore } from 'react'
import { createThemeStore } from './store'

export type { ThemePreference, ResolvedTheme } from './store'

// One store for the browser, independent of the authenticated session and route.
const store = createThemeStore(window)

export function useThemePreference() {
  const preference = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return [preference, store.setPreference] as const
}
