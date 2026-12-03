import type { MouseEvent, ReactNode } from 'react'
import { Icon, NavItem } from '../../shared/ui'
import './ui.css'

const sections = [
  { id: 'history', label: 'История', icon: 'history' },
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

export function AppNavigation({ links, current, children, onNavigate }: AppNavigationProps) {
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
    <div className="fq-app-navigation">
      <header className="fq-app-navigation__header">
        <div className="fq-app-navigation__header-inner">
          <span className="fq-app-navigation__brand">FitQuest</span>
          <nav aria-label="Основная навигация">
            <ul className="fq-app-navigation__top">{renderItems('top')}</ul>
          </nav>
        </div>
      </header>
      {children}
      <nav className="fq-app-navigation__bottom" aria-label="Разделы FitQuest">
        <ul>{renderItems('bottom')}</ul>
      </nav>
    </div>
  )
}
