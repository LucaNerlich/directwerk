'use client'

import { style } from '@react-spectrum/s2/style' with {type: 'macro'}
import type { ComponentProps } from 'react'

const label = style({ font: 'ui-sm', fontWeight: 'medium', color: 'neutral' })

function Label({ className, ...props }: ComponentProps<'label'>) {
  return <label className={label + (className ? ` ${className}` : '')} {...props} />
}

export { Label }
