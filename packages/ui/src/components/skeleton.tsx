import type { ComponentProps } from 'react'

function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden="true"
      className={'dw-skeleton' + (className ? ` ${className}` : '')}
      {...props}
    />
  )
}

export { Skeleton }
