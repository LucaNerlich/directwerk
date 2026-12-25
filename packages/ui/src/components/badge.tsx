'use client'

import { Badge as S2Badge } from '@react-spectrum/s2/Badge'
import type { ReactNode } from 'react'

type BadgeVariant =
  | 'default'
  | 'secondary'
  | 'destructive'
  | 'outline'
  | 'ghost'
  | 'link'
  | 'accent'
  | 'neutral'
  | 'negative'
  | 'positive'
  | 'notice'
  | 'informative'
  | 'gray'

function Badge({
  variant = 'default',
  className,
  children,
  ...props
}: {
  variant?: BadgeVariant
  className?: string
  children?: ReactNode
  [key: string]: unknown
}): React.JSX.Element {
  const fillStyle =
    variant === 'outline' ? 'outline' : variant === 'secondary' || variant === 'ghost' ? 'subtle' : 'bold'
  const mapped =
    variant === 'default' || variant === 'link'
      ? 'accent'
      : variant === 'destructive'
        ? 'negative'
        : variant === 'outline' || variant === 'secondary' || variant === 'ghost'
          ? 'neutral'
          : variant
  return (
    <S2Badge
      UNSAFE_className={className}
      fillStyle={fillStyle}
      variant={mapped as 'accent'}
      {...(props as Record<string, unknown>)}
    >
      {children}
    </S2Badge>
  )
}

export { Badge }
