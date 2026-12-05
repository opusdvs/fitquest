import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createThemeStore, themeStorageKey } from './store'

let store: ReturnType<typeof createThemeStore> | undefined
let media: EventTarget & { matches: boolean }
const root = document.documentElement

beforeEach(() => {
  localStorage.clear()
  media = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', vi.fn(() => media))
})

afterEach(() => {
  store?.dispose()
  store = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

function changeSystem(dark: boolean) {
  media.matches = dark
  media.dispatchEvent(new Event('change'))
}

function sendStorage(key: string | null, storageArea = localStorage) {
  window.dispatchEvent(new StorageEvent('storage', { key, storageArea }))
}

describe('theme preference store', () => {
  it.each([null, 'system', 'invalid'])('uses the device setting for stored value %s', value => {
    if (value !== null) localStorage.setItem(themeStorageKey, value)
    media.matches = true
    store = createThemeStore(window)
    expect(store.getSnapshot()).toBe('system')
    expect(root.dataset.themeMode).toBe('system')
    expect(root.dataset.theme).toBe('dark')
    changeSystem(false)
    expect(root.dataset.theme).toBe('light')
  })

  it.each(['light', 'dark'] as const)('keeps stored %s independent of the device setting', preference => {
    localStorage.setItem(themeStorageKey, preference)
    store = createThemeStore(window)
    changeSystem(true)
    changeSystem(false)
    expect(root.dataset.theme).toBe(preference)
    expect(store.getSnapshot()).toBe(preference)
  })

  it('updates the document, persists immediately, and notifies subscribers when the choice changes', () => {
    store = createThemeStore(window)
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    store.setPreference('dark')
    expect(root.dataset.theme).toBe('dark')
    expect(root.dataset.themeMode).toBe('dark')
    expect(localStorage.getItem(themeStorageKey)).toBe('dark')
    expect(listener).toHaveBeenCalledTimes(1)
    store.setPreference('system')
    changeSystem(true)
    expect(root.dataset.theme).toBe('dark')
    expect(root.dataset.themeMode).toBe('system')
    expect(localStorage.getItem(themeStorageKey)).toBe('system')
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
    store.setPreference('light')
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('uses the latest shared storage value, including deletion and clearing, but ignores unrelated storage events', () => {
    store = createThemeStore(window)
    localStorage.setItem(themeStorageKey, 'dark')
    sendStorage('unrelated')
    sendStorage(themeStorageKey, sessionStorage)
    expect(store.getSnapshot()).toBe('system')
    sendStorage(themeStorageKey)
    expect(root.dataset.theme).toBe('dark')
    localStorage.setItem(themeStorageKey, 'light')
    sendStorage(themeStorageKey)
    expect(root.dataset.theme).toBe('light')
    localStorage.removeItem(themeStorageKey)
    changeSystem(true)
    sendStorage(themeStorageKey)
    expect(store.getSnapshot()).toBe('system')
    expect(root.dataset.theme).toBe('dark')
    localStorage.setItem(themeStorageKey, 'light')
    sendStorage(themeStorageKey)
    localStorage.clear()
    sendStorage(null)
    expect(store.getSnapshot()).toBe('system')
    expect(root.dataset.theme).toBe('dark')
  })

  it('remains usable for the current page with inaccessible local storage', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('Storage unavailable') })
    store = createThemeStore(window)
    expect(store.getSnapshot()).toBe('system')
    expect(root.dataset.theme).toBe('light')
    store.setPreference('dark')
    expect(root.dataset.theme).toBe('dark')
    store.setPreference('system')
    changeSystem(false)
    expect(root.dataset.theme).toBe('light')
    changeSystem(true)
    expect(root.dataset.theme).toBe('dark')
  })

  it('defaults to light when matchMedia is unavailable', () => {
    vi.stubGlobal('matchMedia', undefined)
    store = createThemeStore(window)
    expect(root.dataset.theme).toBe('light')
    store.setPreference('dark')
    expect(root.dataset.theme).toBe('dark')
  })
})
