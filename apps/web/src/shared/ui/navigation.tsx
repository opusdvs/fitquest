import type { ComponentPropsWithRef, ReactNode } from 'react'
import './navigation.css'

type NavItemProps = Omit<ComponentPropsWithRef<'a'>, 'aria-current' | 'children' | 'href'> & {
  href: string
  label: string
  icon: ReactNode
  current?: boolean
  placement?: 'top' | 'bottom'
}

export function NavItem({
  label,
  icon,
  current,
  placement = 'top',
  className = '',
  ...props
}: NavItemProps) {
  return (
    <a
      {...props}
      className={`fq-nav-item ${className}`}
      data-placement={placement}
      aria-current={current ? 'page' : undefined}
    >
      <span className="fq-nav-item__icon" aria-hidden="true">{icon}</span>
      <span className="fq-nav-item__label">{label}</span>
    </a>
  )
}
