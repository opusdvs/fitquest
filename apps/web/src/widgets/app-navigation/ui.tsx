import { type MouseEvent, type ReactNode, useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router'
import { Icon, NavItem, ThemeSwitcher } from '../../shared/ui'
import './ui.css'

const sections = [
  { id: 'calendar', label: 'Календарь', icon: 'calendar-days' },
  { id: 'exercises', label: 'Упражнения', icon: 'dumbbell' },
  { id: 'profile', label: 'Профиль', icon: 'user-round' },
] as const

type NavigationSection = (typeof sections)[number]['id']

type AppNavigationProps = {
  links: Record<NavigationSection, string>
  current?: NavigationSection
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>, href: string) => void
  children: ReactNode
}

export function GuestHeader({ homeLink = false }: { homeLink?: boolean }) {
  return (
    <header className="fq-guest-header">
      {homeLink
        ? <Link className="fq-guest-header__brand" to="/" aria-label="FitQuest — главная страница">FitQuest</Link>
        : <span className="fq-guest-header__brand">FitQuest</span>}
      <ThemeSwitcher />
    </header>
  )
}

export function AppNavigation({ links, current, children, onNavigate }: AppNavigationProps) {
  const root = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLElement>(null)
  const bottom = useRef<HTMLElement>(null)

  // The navigation can be taller than its default tokens when text is enlarged.
  useLayoutEffect(() => {
    const shell = root.current
    const topBar = header.current
    const bottomBar = bottom.current
    if (!shell || !topBar || !bottomBar || typeof ResizeObserver === 'undefined') return
    function measure() {
      shell?.style.setProperty('--fq-header-actual', `${topBar?.offsetHeight ?? 0}px`)
      shell?.style.setProperty('--fq-bottom-actual', `${bottomBar?.offsetHeight ?? 0}px`)
    }
    const resize = new ResizeObserver(measure)
    resize.observe(topBar)
    resize.observe(bottomBar)
    measure()

    // Browsers may treat sticky-covered controls as already in view. Recheck
    // after native focus scrolling to keep the control and its ring visible.
    let frame = 0
    function reveal(event: FocusEvent) {
      const target = event.target
      if (!(target instanceof HTMLElement) || !target.closest('main') || target.closest('dialog')) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (target !== document.activeElement || !target.matches(':focus-visible')) return
        const control = target.closest('.fq-field-control, .fq-checkbox') ?? target
        const rect = control.getBoundingClientRect()
        const clearance = 4
        const top = (topBar?.getBoundingClientRect().bottom ?? 0) + clearance
        // Focus margin also reserves room for optional fixed actions inside the page.
        const style = getComputedStyle(target)
        const bottomMargin = Number.parseFloat(style.scrollMarginBlockEnd)
        const bottomClearance = style.getPropertyValue('--fq-focus-overlay-bottom') && Number.isFinite(bottomMargin)
          ? Math.max(clearance, bottomMargin - (bottomBar?.offsetHeight ?? 0)) : clearance
        const bottom = (bottomBar?.offsetHeight ? bottomBar.getBoundingClientRect().top : window.innerHeight) - bottomClearance
        if (rect.height > bottom - top) return
        if (rect.top < top) window.scrollBy(0, rect.top - top)
        else if (rect.bottom > bottom) window.scrollBy(0, rect.bottom - bottom)
      })
    }
    shell.addEventListener('focusin', reveal)
    return () => {
      resize.disconnect()
      shell.removeEventListener('focusin', reveal)
      cancelAnimationFrame(frame)
    }
  }, [])

  function renderItems(placement: 'top' | 'bottom') {
    return sections.map(({ id, label, icon }) => (
      <li key={id} data-section={id}>
        <NavItem
          href={links[id]}
          label={label}
          icon={<Icon name={icon} size="status" />}
          current={id === current}
          placement={placement}
          onClick={onNavigate ? (event) => onNavigate(event, links[id]) : undefined}
        />
      </li>
    ))
  }

  return (
    <div className="fq-app-navigation" ref={root}>
      <header className="fq-app-navigation__header" ref={header}>
        <div className="fq-app-navigation__header-inner">
          <span className="fq-app-navigation__brand">FitQuest</span>
          <div className="fq-app-navigation__header-actions">
            <nav aria-label="Основная навигация">
              <ul className="fq-app-navigation__top">{renderItems('top')}</ul>
            </nav>
            <ThemeSwitcher />
          </div>
        </div>
      </header>
      {children}
      <nav ref={bottom} className="fq-app-navigation__bottom" aria-label="Разделы FitQuest">
        <ul>{renderItems('bottom')}</ul>
      </nav>
    </div>
  )
}
