'use client'

import { ProgressBar } from '@react-spectrum/s2/ProgressBar'
import { useCallback, useEffect, useRef } from 'react'

function Progress({
  value,
  className,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-valuetext': ariaValueText,
  ...props
}: {
  value: number
  className?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-valuetext'?: string
  [key: string]: unknown
}): React.JSX.Element {
  const clamped = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0
  const barRef = useRef<HTMLElement | null>(null)
  const setRef = useCallback((node: unknown) => {
    const element =
      node && typeof node === 'object' && 'UNSAFE_getDOMNode' in node &&
      typeof (node as {UNSAFE_getDOMNode?: unknown}).UNSAFE_getDOMNode === 'function'
        ? (node as {UNSAFE_getDOMNode: () => HTMLElement}).UNSAFE_getDOMNode()
        : node instanceof HTMLElement
          ? node
          : null
    barRef.current = element
  }, [])

  useEffect(() => {
    const element = barRef.current
    if (element === null || ariaValueText === undefined) {
      return
    }
    element.setAttribute('aria-valuetext', ariaValueText)
  }, [ariaValueText, clamped])

  return (
    <ProgressBar
      UNSAFE_className={className}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      ref={setRef as never}
      value={clamped}
      {...(props as Record<string, unknown>)}
    />
  )
}

export { Progress }
