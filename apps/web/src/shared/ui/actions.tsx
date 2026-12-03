import type { ComponentPropsWithRef, ReactNode } from 'react'
import { Icon } from './icon'
import './actions.css'

export type ButtonProps = ComponentPropsWithRef<'button'> & {
  tone?: 'primary' | 'secondary' | 'text' | 'danger'
  loadingLabel?: string
}

export function Button({
  tone = 'primary',
  type = 'button',
  loadingLabel,
  children,
  className,
  onClick,
  'aria-disabled': ariaDisabled,
  ...props
}: ButtonProps) {
  const loading = loadingLabel !== undefined

  return (
    <>
      <button
        {...props}
        type={type}
        className={className ? `fq-button ${className}` : 'fq-button'}
        data-tone={tone}
        data-loading={loading || undefined}
        aria-disabled={loading || ariaDisabled}
        onClick={(event) => {
          if (loading || ariaDisabled === true || ariaDisabled === 'true') {
            event.preventDefault()
            event.stopPropagation()
            return
          }

          onClick?.(event)
        }}
      >
        <span className="fq-button-label">{children}</span>
        {loading && (
          <span className="fq-button-loading">
            <Icon name="loader-circle" size="status" />
            <span>{loadingLabel}</span>
          </span>
        )}
      </button>
      <span className="fq-button-status" role="status">{loadingLabel}</span>
    </>
  )
}

export type IconButtonProps = Omit<ComponentPropsWithRef<'button'>, 'children' | 'aria-label'> & {
  label: string
  icon: ReactNode
}

export function IconButton({
  label,
  icon,
  type = 'button',
  className,
  ...props
}: IconButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={className ? `fq-icon-button ${className}` : 'fq-icon-button'}
      aria-label={label}
    >
      <span className="fq-icon-button-icon" aria-hidden="true">{icon}</span>
    </button>
  )
}
