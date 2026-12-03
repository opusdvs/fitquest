import type { ComponentPropsWithRef, ReactNode } from 'react'
import { Icon } from './icon'
import './feedback.css'

type NoticeProps = Omit<ComponentPropsWithRef<'div'>, 'role'> & {
  tone: 'success' | 'error'
  role?: 'status' | 'alert'
}

export function Notice({
  tone,
  role = 'status',
  children,
  className,
  ...props
}: NoticeProps) {
  return (
    <div
      {...props}
      role={role}
      className={className ? `fq-notice ${className}` : 'fq-notice'}
      data-tone={tone}
    >
      <Icon
        name={tone === 'error' ? 'circle-alert' : 'circle-check'}
        size="status"
      />
      <div className="fq-notice__message">{children}</div>
    </div>
  )
}

type ContentStateProps = {
  state: 'loading' | 'empty' | 'error' | 'refresh-error'
  title: string
  message?: string
  action?: ReactNode
  className?: string
}

export function ContentState({
  state,
  title,
  message,
  action,
  className,
}: ContentStateProps) {
  const icon = (
    {
      loading: 'loader-circle',
      empty: null,
      error: 'circle-alert',
      'refresh-error': 'circle-alert',
    } as const
  )[state]

  return (
    <div
      className={
        className ? `fq-content-state ${className}` : 'fq-content-state'
      }
      data-state={state}
    >
      <div className="fq-content-state__status" role="status">
        <p className="fq-content-state__title">
          {icon && (
            <Icon
              name={icon}
              size="status"
              className="fq-content-state__icon"
            />
          )}
          <span>{title}</span>
        </p>
        {message && <p className="fq-content-state__message">{message}</p>}
      </div>
      {action && <div className="fq-content-state__action">{action}</div>}
    </div>
  )
}
