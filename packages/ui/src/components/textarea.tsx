'use client'

import { TextArea } from '@react-spectrum/s2/TextArea'
import type { ChangeEvent, ComponentProps } from 'react'

type Props = Omit<ComponentProps<'textarea'>, 'onChange' | 'value' | 'defaultValue'> & {
  className?: string
  value?: string | number | readonly string[]
  defaultValue?: string | number | readonly string[]
  onChange?: (event: ChangeEvent<HTMLTextAreaElement>) => void
}

function Textarea({ className, onChange, value, defaultValue, ...props }: Props) {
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
