import './icon.css'

type IconName =
  | 'arrow-right'
  | 'calendar-days'
  | 'check'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'circle-alert'
  | 'circle-check'
  | 'dumbbell'
  | 'ellipsis-vertical'
  | 'plus'
  | 'pencil'
  | 'history'
  | 'info'
  | 'loader-circle'
  | 'sun'
  | 'moon'
  | 'monitor'
  | 'star'
  | 'star-filled'
  | 'trash-2'
  | 'user-round'

type IconProps = {
  name: IconName
  size?: 'small' | 'status' | 'standard'
  className?: string
}

export function Icon({ name, size = 'standard', className = '' }: IconProps) {
  return (
    <span
      aria-hidden="true"
      className={`fq-icon ${className}`}
      data-icon={name}
      data-size={size}
    />
  )
}
