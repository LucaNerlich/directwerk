'use client'

import { TextArea } from '@react-spectrum/s2/TextArea'
import { style } from '@react-spectrum/s2/style' with {type: 'macro'}
import type { ChangeEvent, ComponentProps } from 'react'

const nativeTextarea = style({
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
  resize: 'vertical',
})

type Props = Omit<ComponentProps<'textarea'>, 'onChange' | 'value' | 'defaultValue'> & {
  className?: string
  value?: string | number | readonly string[]
  defaultValue?: string | number | readonly string[]
  onChange?: (event: ChangeEvent<HTMLTextAreaElement>) => void
}

function Textarea({ className, onChange, value, defaultValue, rows, ...props }: Props) {
  if (rows !== undefined) {
    return (
      <textarea
        className={nativeTextarea + (className ? ` ${className}` : '')}
        onChange={onChange}
        rows={rows}
        {...props}
        {...(value === undefined ? {} : {value})}
        {...(defaultValue === undefined ? {} : {defaultValue})}
      />
    )
  }
  return (
    <TextArea
      UNSAFE_className={className}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
      isDisabled={(props as { disabled?: boolean }).disabled}
      isReadOnly={(props as { readOnly?: boolean }).readOnly}
      isRequired={(props as { required?: boolean }).required}
      onChange={(next) => {
        onChange?.({
          target: { value: next, name: props.name },
          currentTarget: { value: next, name: props.name },
        } as unknown as ChangeEvent<HTMLTextAreaElement>)
      }}
      value={value === undefined ? undefined : String(value)}
      {...(props as Record<string, unknown>)}
    />
  )
}

export { Textarea }
