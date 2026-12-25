'use client'

import { Content, Heading, InlineAlert } from '@react-spectrum/s2/InlineAlert'
import { style } from '@react-spectrum/s2/style' with {type: 'macro'}
import type { ReactNode } from 'react'

type AlertVariant = 'default' | 'destructive'

const statusSurface = style({
  display: 'flex',
  flexDirection: 'column',
  width: 'full',
  boxSizing: 'border-box',
  gap: 4,
  paddingX: 12,
  paddingY: 8,
  borderRadius: 'lg',
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'gray-200',
  backgroundColor: 'layer-1',
  font: 'body-sm',
  color: 'neutral',
})

const alertTitle = style({fontWeight: 'bold'})

function Alert({
  variant = 'default',
  className,
  children,
  role,
  ...props
}: {
  variant?: AlertVariant
  className?: string
  children?: ReactNode
  'aria-live'?: 'polite' | 'assertive' | 'off'
  id?: string
  role?: string
  [key: string]: unknown
}): React.JSX.Element {
  if (role !== undefined && role !== 'alert') {
    return (
      <div
        className={statusSurface + (className ? ` ${className}` : '')}
        role={role}
        {...(props as Record<string, unknown>)}
      >
        {children}
      </div>
    )
  }
  return (
    <InlineAlert
      UNSAFE_className={className}
      variant={variant === 'destructive' ? 'negative' : 'informative'}
      {...(props as Record<string, unknown>)}
    >
      {children}
    </InlineAlert>
  )
}

function AlertTitle({
  children,
  className,
  ...props
}: {
  children?: ReactNode
  className?: string
  [key: string]: unknown
}): React.JSX.Element {
  return (
    <Heading
      UNSAFE_className={alertTitle + (className ? ` ${className}` : '')}
      {...(props as Record<string, unknown>)}
    >
      {children}
    </Heading>
  )
}

function AlertDescription({
  children,
  className,
  ...props
}: {
  children?: ReactNode
  className?: string
  [key: string]: unknown
}): React.JSX.Element {
  return (
    <Content
      UNSAFE_className={className}
      {...(props as Record<string, unknown>)}
    >
      {children}
    </Content>
  )
}

function AlertAction({
  children,
  className,
  ...props
}: {
  children?: ReactNode
  className?: string
  [key: string]: unknown
}): React.JSX.Element {
  return (
    <div className={className} {...(props as Record<string, unknown>)}>
      {children}
    </div>
  )
}

export { Alert, AlertTitle, AlertDescription, AlertAction }
