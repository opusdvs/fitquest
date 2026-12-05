import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { themeStorageKey } from '../lib/theme/store'
import { ThemeSwitcher } from './theme-switcher'

function resetPreference() {
  localStorage.removeItem(themeStorageKey)
  window.dispatchEvent(new StorageEvent('storage', { key: themeStorageKey, storageArea: localStorage }))
}

beforeEach(resetPreference)
afterEach(() => {
  cleanup()
  resetPreference()
})

describe('theme picker in the header', () => {
  it('opens with the chosen mode focused, supports wrapping and restores focus after choice', () => {
    render(<ThemeSwitcher />)
    const trigger = screen.getByRole('button', { name: 'Тема: Системная' })
    fireEvent.click(trigger)
    const system = screen.getByRole('menuitemradio', { name: 'Системная' })
    const light = screen.getByRole('menuitemradio', { name: 'Светлая' })
    const dark = screen.getByRole('menuitemradio', { name: 'Тёмная' })
    expect(system.getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(system)
    fireEvent.keyDown(system, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(light)
    fireEvent.keyDown(light, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(dark)
    fireEvent.keyDown(dark, { key: 'End' })
    expect(document.activeElement).toBe(system)
    fireEvent.keyDown(system, { key: 'Home' })
    expect(document.activeElement).toBe(light)
    fireEvent.keyDown(light, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(system)
    fireEvent.click(dark)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByRole('button', { name: 'Тема: Тёмная' })).toBe(trigger)
    expect(document.activeElement).toBe(trigger)
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(themeStorageKey)).toBe('dark')
  })

  it('dismisses without changing the preference on Escape and outside interaction', () => {
    render(<><ThemeSwitcher /><button type="button">Другой элемент</button></>)
    const trigger = screen.getByRole('button', { name: 'Тема: Системная' })
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const light = screen.getByRole('menuitemradio', { name: 'Светлая' })
    expect(document.activeElement).toBe(light)
    fireEvent.keyDown(light, { key: 'Escape' })
    expect(document.activeElement).toBe(trigger)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getByRole('menuitemradio', { name: 'Системная' }), { key: 'Tab' })
    expect(document.activeElement).toBe(trigger)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(trigger)
    const other = screen.getByRole('button', { name: 'Другой элемент' })
    act(() => { other.focus() })
    expect(document.activeElement).toBe(other)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(trigger)
    fireEvent.pointerDown(other)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(localStorage.getItem(themeStorageKey)).toBeNull()
  })
})
