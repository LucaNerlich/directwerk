'use client'

import { TextField } from '@react-spectrum/s2/TextField'
import { style } from '@react-spectrum/s2/style' with {type: 'macro'}
import type { ChangeEvent, ComponentProps } from 'react'

const nativeInput = style({
  width: 'full',
  minWidth: 0,
  boxSizing: 'border-box',
  borderRadius: 'default',
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'gray-300',
  paddingX: 12,
  paddingY: 8,
  font: 'ui-sm',
  backgroundColor: 'gray-25',
  color: 'neutral',
})

type Props = Omit<ComponentProps<'input'>, 'onChange' | 'value' | 'defaultValue' | 'size'> & {
  className?: string
  value?: string | number | readonly string[]
  defaultValue?: string | number | readonly string[]
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void
  type?: string
}

const nativeFallbackTypes = new Set(['hidden', 'radio', 'checkbox', 'color', 'range'])

function Input({ className, onChange, value, defaultValue, type, ...props }: Props) {
  // React Aria's text field does not forward numeric DOM constraints/step; keep a native
  // number input when callers rely on min/max/step so browser validation still works.
  const styledNative =
    type === 'file' ||
    (type === 'number' && (props.min !== undefined || props.max !== undefined || props.step !== undefined))
  if (styledNative || (type !== undefined && nativeFallbackTypes.has(type))) {
    return (
      <input
        className={styledNative ? nativeInput + (className ? ` ${className}` : '') : className}
        onChange={onChange}
        type={type}
        {...props}
        value={value}
        defaultValue={defaultValue}
      />
    )
  }

  return (
    <TextField
      UNSAFE_className={className}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
      isDisabled={(props as { disabled?: boolean }).disabled}
      isInvalid={(props as { 'aria-invalid'?: boolean | 'true' | 'false' })['aria-invalid'] === true || (props as { 'aria-invalid'?: boolean | 'true' | 'false' })['aria-invalid'] === 'true'}
      isReadOnly={(props as { readOnly?: boolean }).readOnly}
      isRequired={(props as { required?: boolean }).required}
      onChange={(next) => {
        onChange?.({
          target: { value: next, name: props.name },
          currentTarget: { value: next, name: props.name },
        } as unknown as ChangeEvent<HTMLInputElement>)
      }}
      type={type as 'text' | undefined}
      value={value === undefined ? undefined : String(value)}
      {...(props as Record<string, unknown>)}
    />
  )
}

export { Input }
