'use client'

import { ProgressBar } from '@react-spectrum/s2/ProgressBar'

function Progress({
  value,
  className,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: {
  value: number
  className?: string
  'aria-label'?: string
  'aria-labelledby'?: string
}): React.JSX.Element {
  const clamped = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0
  return (
    <ProgressBar
      UNSAFE_className={className}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      value={clamped}
    />
  )
}

export { Progress }
