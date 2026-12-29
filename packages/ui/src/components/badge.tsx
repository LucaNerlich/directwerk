'use client'

import { Badge as S2Badge } from '@react-spectrum/s2/Badge'
import type { ComponentProps, ReactNode } from 'react'

type S2BadgeProps = ComponentProps<typeof S2Badge>

const VARIANT_MAP = {
  default: { variant: 'accent', fillStyle: 'bold' },
  secondary: { variant: 'neutral', fillStyle: 'subtle' },
  destructive: { variant: 'negative', fillStyle: 'bold' },
  outline: { variant: 'neutral', fillStyle: 'outline' },
} satisfies Record<string, Pick<S2BadgeProps, 'variant' | 'fillStyle'>>

function Badge({
  variant = 'default',
  className,
  children,
  ...props
}: {
  variant?: keyof typeof VARIANT_MAP
  className?: string
  children?: ReactNode
  [key: string]: unknown
}): React.JSX.Element {
  return (
    <S2Badge UNSAFE_className={className} {...VARIANT_MAP[variant]} {...(props as Record<string, unknown>)}>
      {children}
    </S2Badge>
  )
}

export { Badge }
