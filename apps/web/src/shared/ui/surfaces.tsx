import { type ComponentPropsWithRef, type ReactNode, useId } from 'react'
import { Icon } from './icon'
import './surfaces.css'

type CardProps = ComponentPropsWithRef<'section'> & {
  heading?: ReactNode
  headingLevel?: 2 | 3 | 4 | 5 | 6
}

export function Card({
  heading,
  headingLevel = 2,
  className,
  children,
  ...props
}: CardProps) {
  const headingId = useId()
  const Heading = `h${headingLevel}` as const

  return (
    <section
      aria-labelledby={heading != null ? headingId : undefined}
      {...props}
      className={className ? `fq-card ${className}` : 'fq-card'}
    >
      {heading != null && (
        <Heading id={headingId} className="fq-card__heading">
          {heading}
        </Heading>
      )}
      <div className="fq-card__content">{children}</div>
    </section>
  )
}

type ListRowContent = {
  title: ReactNode
  metadata?: ReactNode
  leading?: ReactNode
}

type ListRowProps = ListRowContent &
  (
    | ({ variant?: 'static' } & Omit<
        ComponentPropsWithRef<'div'>,
        'title' | 'children' | 'onClick'
      >)
    | ({ variant: 'link'; href: string } & Omit<
        ComponentPropsWithRef<'a'>,
        'title' | 'children' | 'href'
      >)
    | ({ variant: 'button' } & Omit<
        ComponentPropsWithRef<'button'>,
        'title' | 'children'
      >)
  )

export function ListRow(props: ListRowProps) {
  const className = props.className
    ? `fq-list-row ${props.className}`
    : 'fq-list-row'
  const content = (
    <span className="fq-list-row__content">
      <span className="fq-list-row__title">{props.title}</span>
      {props.metadata != null && (
        <span className="fq-list-row__metadata">{props.metadata}</span>
      )}
    </span>
  )

  if (props.variant === 'link') {
    const { variant, title, metadata, leading, ...link } = props
    return (
      <a {...link} className={className}>
        {leading}
        {content}
        <Icon name="chevron-right" size="small" />
      </a>
    )
  }

  if (props.variant === 'button') {
    const { variant, title, metadata, leading, type = 'button', ...button } = props
    return (
      <button {...button} className={className} type={type}>
        {leading}
        {content}
        <Icon name="chevron-right" size="small" />
      </button>
    )
  }

  const { variant, title, metadata, leading, ...container } = props
  return (
    <div {...container} className={className}>
      {leading}
      {content}
    </div>
  )
}

export function TableHeader({
  className,
  scope = 'col',
  ...props
}: ComponentPropsWithRef<'th'>) {
  return (
    <th
      {...props}
      className={className ? `fq-table-header ${className}` : 'fq-table-header'}
      scope={scope}
    />
  )
}

export function TableRow({ className, ...props }: ComponentPropsWithRef<'tr'>) {
  return (
    <tr
      {...props}
      className={className ? `fq-table-row ${className}` : 'fq-table-row'}
    />
  )
}
