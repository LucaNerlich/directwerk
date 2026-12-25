'use client'

import { Checkbox as S2Checkbox } from '@react-spectrum/s2/Checkbox'
import type { ReactNode } from 'react'

type Props = {
  checked?: boolean
  defaultChecked?: boolean
  indeterminate?: boolean
  disabled?: boolean
  className?: string
  children?: ReactNode
  onCheckedChange?: (checked: boolean) => void
  'aria-label'?: string
  id?: string
  name?: string
  value?: string
  required?: boolean
}

function Checkbox({
  checked,
  defaultChecked,
  indeterminate,
  disabled,
  className,
  children,
  onCheckedChange,
  ...props
}: Props) {
  return (
    <S2Checkbox
      UNSAFE_className={className}
      defaultSelected={defaultChecked}
      isDisabled={disabled}
      isIndeterminate={indeterminate}
      isSelected={checked}
      aria-disabled={disabled ? true : undefined}
      onChange={onCheckedChange}
      {...(props as Record<string, unknown>)}
    >
      {children}
    </S2Checkbox>
  )
}

export { Checkbox }
