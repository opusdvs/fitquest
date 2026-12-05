import { type ComponentPropsWithRef, type ReactNode, useId } from 'react'
import { Icon } from './icon'
import './fields.css'

type FieldProps = {
  label: string
  hint?: string
  error?: string
}

type ControlProps = {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: ComponentPropsWithRef<'input'>['aria-invalid']
}

type FieldLayoutProps = FieldProps & Partial<ControlProps> & {
  unit?: string
  hideLabel?: boolean
  children: (props: ControlProps) => ReactNode
}

function Field({
  id: providedId,
  label,
  hideLabel,
  hint,
  error,
  unit,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  children,
}: FieldLayoutProps) {
  const generatedId = useId()
  const id = providedId ?? generatedId
  const unitId = unit ? `${id}-unit` : undefined
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const descriptions = [describedBy, unitId, hintId, errorId].filter(Boolean).join(' ')

  return (
    <div className="fq-field">
      <label className={hideLabel ? 'fq-visually-hidden' : 'fq-field-label'} htmlFor={id}>{label}</label>
      <div className="fq-field-control">
        {children({
          id,
          'aria-describedby': descriptions || undefined,
          'aria-invalid': error ? true : invalid,
        })}
        {unit && <span className="fq-field-unit" id={unitId}>{unit}</span>}
      </div>
      {error && (
        <div className="fq-field-error" id={errorId}>
          <Icon name="circle-alert" size="small" />
          <span>{error}</span>
        </div>
      )}
      {hint && <div className="fq-field-hint" id={hintId}>{hint}</div>}
    </div>
  )
}

export type TextFieldProps = ComponentPropsWithRef<'input'> & FieldProps & { hideLabel?: boolean }

type InputFieldProps = TextFieldProps & {
  numeric?: boolean
  unit?: string
}

function InputField({
  id,
  label,
  hideLabel,
  hint,
  error,
  numeric,
  unit,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...props
}: InputFieldProps) {
  return (
    <Field
      id={id}
      label={label}
      hideLabel={hideLabel}
      hint={hint}
      error={error}
      unit={unit}
      aria-describedby={describedBy}
      aria-invalid={invalid}
    >
      {(control) => (
        <input
          {...props}
          {...control}
          data-numeric={numeric || undefined}
          className={className ? `fq-field-input ${className}` : 'fq-field-input'}
        />
      )}
    </Field>
  )
}

export function TextField(props: TextFieldProps) {
  return <InputField {...props} />
}

export type NumberFieldProps = Omit<TextFieldProps, 'type' | 'inputMode' | 'value' | 'defaultValue'> & {
  kind?: 'integer' | 'decimal'
  unit?: string
  value?: string
  defaultValue?: string
}

export function NumberField({ kind = 'integer', ...props }: NumberFieldProps) {
  return (
    <InputField
      {...props}
      numeric
      type="text"
      inputMode={kind === 'decimal' ? 'decimal' : 'numeric'}
    />
  )
}

export type SelectProps = Omit<ComponentPropsWithRef<'select'>, 'multiple' | 'size'> & FieldProps & {
  placeholder?: string
}

export function Select({
  id,
  label,
  hint,
  error,
  className,
  defaultValue,
  value,
  placeholder,
  children,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...props
}: SelectProps) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      aria-describedby={describedBy}
      aria-invalid={invalid}
    >
      {(control) => (
        <>
          <select
            {...props}
            {...control}
            className={className ? `fq-field-input ${className}` : 'fq-field-input'}
            value={value}
            defaultValue={value === undefined ? defaultValue ?? (placeholder ? '' : undefined) : undefined}
          >
            {placeholder && <option value="" data-placeholder>{placeholder}</option>}
            {children}
          </select>
          <Icon name="chevron-down" size="small" className="fq-select-icon" />
        </>
      )}
    </Field>
  )
}

export type CheckboxProps = Omit<ComponentPropsWithRef<'input'>, 'type'> & {
  label: string
}

export function Checkbox({ label, className, ...props }: CheckboxProps) {
  return (
    <label className={className ? `fq-checkbox ${className}` : 'fq-checkbox'}>
      <span className="fq-checkbox-control">
        <input {...props} type="checkbox" className="fq-checkbox-input" />
        <Icon name="check" size="small" className="fq-checkbox-icon" />
      </span>
      <span>{label}</span>
    </label>
  )
}
