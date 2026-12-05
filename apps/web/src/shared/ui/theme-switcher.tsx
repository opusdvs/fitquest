import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { type ThemePreference, useThemePreference } from '../lib/theme'
import { IconButton } from './actions'
import { Icon } from './icon'
import './theme-switcher.css'

const options = [
  { value: 'light', label: 'Светлая', icon: 'sun' },
  { value: 'dark', label: 'Тёмная', icon: 'moon' },
  { value: 'system', label: 'Системная', icon: 'monitor' },
] as const

export function ThemeSwitcher() {
  const [preference, setPreference] = useThemePreference()
  const [open, setOpen] = useState(false)
  const current = options.findIndex(option => option.value === preference)
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const items = useRef<Array<HTMLButtonElement | null>>([])
  const initialFocus = useRef(current)

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function openMenu(index: number) {
    initialFocus.current = index
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (open) items.current[initialFocus.current]?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
    }
  }, [open])

  function select(next: ThemePreference) {
    setPreference(next)
    close()
  }

  function handleEscape(event: KeyboardEvent<HTMLButtonElement>) {
    if (open && event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return true
    }
    return false
  }

  function navigateMenu(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (handleEscape(event)) return
    if (event.key === 'Tab') {
      // Resume the natural tab order from the menu button.
      close()
      return
    }
    const count = options.length
    const next = event.key === 'ArrowDown' ? (index + 1) % count
      : event.key === 'ArrowUp' ? (index + count - 1) % count
      : event.key === 'Home' ? 0
      : event.key === 'End' ? count - 1
      : undefined
    if (next !== undefined) {
      event.preventDefault()
      items.current[next]?.focus()
    }
  }

  return (
    <div className="fq-theme-switcher" ref={root}>
      <IconButton
        ref={trigger}
        label={`Тема: ${options[current].label}`}
        icon={<Icon name={options[current].icon} />}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => open ? close() : openMenu(current)}
        onKeyDown={(event) => {
          if (handleEscape(event)) return
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const index = event.key === 'ArrowDown' ? 0 : options.length - 1
            if (open) items.current[index]?.focus()
            else openMenu(index)
          }
        }}
      />
      {open && (
        <div id={id} role="menu" aria-label="Тема" className="fq-theme-switcher__menu">
          {options.map(({ value, label, icon }, index) => (
            <button
              key={value}
              ref={element => { items.current[index] = element }}
              type="button"
              role="menuitemradio"
              aria-checked={value === preference}
              tabIndex={-1}
              className="fq-theme-switcher__option"
              onClick={() => select(value)}
              onKeyDown={(event) => navigateMenu(event, index)}
            >
              <Icon name={icon} />
              <span>{label}</span>
              {value === preference && <Icon name="check" size="small" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
