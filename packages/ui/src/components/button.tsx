'use client'

import { Button as S2Button } from '@react-spectrum/s2/Button'
import { LinkButton } from '@react-spectrum/s2/LinkButton'
import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva } from 'class-variance-authority'
import { useCallback, useRef } from 'react'
import type { ComponentProps, ReactElement, ReactNode, Ref } from 'react'

import { cn } from '#lib/utils'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

type LegacyVariant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'
type LegacySize = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg'

type S2ButtonVariant = 'primary' | 'secondary' | 'accent' | 'negative' | 'premium' | 'genai'

const VARIANT_MAP: Record<LegacyVariant, {variant: S2ButtonVariant; fillStyle?: 'fill' | 'outline'}> = {
  default: { variant: 'primary' },
  outline: { variant: 'secondary', fillStyle: 'outline' },
  secondary: { variant: 'secondary' },
  ghost: { variant: 'secondary', fillStyle: 'outline' },
  destructive: { variant: 'negative', fillStyle: 'outline' },
  link: { variant: 'secondary', fillStyle: 'outline' },
}

const SIZE_MAP: Record<LegacySize, 'S' | 'M' | 'L'> = {
  default: 'M',
  xs: 'S',
  sm: 'S',
  lg: 'L',
  icon: 'M',
  'icon-xs': 'S',
  'icon-sm': 'S',
  'icon-lg': 'L',
}

type Props = Omit<ComponentProps<'button'>, 'onClick' | 'disabled'> & {
  variant?: LegacyVariant | S2ButtonVariant
  size?: LegacySize
  fillStyle?: 'fill' | 'outline'
  disabled?: boolean
  isDisabled?: boolean
  isPending?: boolean
  pending?: boolean
  onClick?: ComponentProps<'button'>['onClick']
  onPress?: (event: unknown) => void
  render?: ReactElement<Record<string, unknown>>
  nativeButton?: boolean
  staticColor?: 'white' | 'black' | 'auto'
  children?: ReactNode
  className?: string
  title?: string
  ref?: Ref<HTMLButtonElement>
}

/**
 * App button wrapper. New code should import S2 Button directly; remaining
 * call sites keep the legacy variant names while delegating to Spectrum S2.
 */
function Button({
  variant = 'default',
  size = 'default',
  fillStyle,
  disabled,
  isDisabled,
  pending,
  isPending,
  onClick,
  onPress,
  render,
  nativeButton,
  className,
  children,
  ref,
  ...rest
}: Props) {
  const nodeRef = useRef<HTMLElement | null>(null)
  const setRef = useCallback(
    (node: unknown) => {
      const element =
        node && typeof node === 'object'
          ? 'UNSAFE_getDOMNode' in node && typeof (node as {UNSAFE_getDOMNode?: unknown}).UNSAFE_getDOMNode === 'function'
            ? (node as {UNSAFE_getDOMNode: () => HTMLElement}).UNSAFE_getDOMNode()
            : 'element' in node
              ? (node as {element: HTMLElement}).element
              : node instanceof HTMLElement
                ? node
                : null
          : (node as HTMLElement | null)
      nodeRef.current = element
      if (typeof ref === 'function') {
        ref(element as HTMLButtonElement | null)
      } else if (ref) {
        ref.current = element as HTMLButtonElement | null
      }
    },
    [ref],
  )
  // Transitional fallback for localized/router link buttons rendered via base-ui's
  // `render` prop and custom ARIA roles (e.g. tabs) that S2 Button does not forward.
  // Migrated apps and the final cleanup remove this path.
  if (render !== undefined || (rest.role !== undefined && rest.role !== 'button')) {
    return (
      <ButtonPrimitive
        className={cn(buttonVariants({ variant: variant as LegacyVariant, size: size as LegacySize, className }))}
        disabled={disabled}
        data-slot="button"
        onClick={onClick}
        ref={ref as never}
        render={render}
        role="button"
        {...(rest as Record<string, unknown>)}
      >
        {children}
      </ButtonPrimitive>
    )
  }

  const isS2Variant = variant in VARIANT_MAP
  const mapped = isS2Variant
    ? VARIANT_MAP[variant as LegacyVariant]
    : { variant: variant as S2ButtonVariant, fillStyle }
  const common = {
    variant: mapped.variant,
    fillStyle: fillStyle ?? mapped.fillStyle,
    size: SIZE_MAP[size],
    isDisabled: isDisabled ?? disabled,
    isPending: isPending ?? pending,
    UNSAFE_className: className,
    'data-slot': 'button',
    onPress:
      onClick !== undefined || onPress !== undefined
        ? (event: unknown) => {
            onPress?.(event)
            if (onClick !== undefined) {
              const domEvent = Object.assign(Object.create((event as object) ?? {}), {
                currentTarget: nodeRef.current,
                target: (event as {target?: EventTarget}).target ?? nodeRef.current,
                nativeEvent: event,
              })
              onClick(domEvent as ComponentProps<'button'>['onClick'] extends (e: infer E) => unknown ? E : never)
            }
          }
        : undefined,
  }

  if (typeof (rest as { href?: unknown }).href === 'string') {
    return (
      <LinkButton
        href={(rest as { href: string }).href}
        {...(rest as Record<string, unknown>)}
        {...common}
        ref={setRef as never}
      >
        {children}
      </LinkButton>
    )
  }

  if (nativeButton === false) {
    return (
      <ButtonPrimitive
        className={cn(buttonVariants({ variant: variant as LegacyVariant, size: size as LegacySize, className }))}
        data-slot="button"
        disabled={disabled}
        onClick={onClick}
        ref={ref as never}
        role="button"
        {...(rest as Record<string, unknown>)}
      >
        {children}
      </ButtonPrimitive>
    )
  }

  return (
    <S2Button {...(rest as Record<string, unknown>)} {...common} ref={setRef as never}>
      {children}
    </S2Button>
  )
}

export { Button, buttonVariants }
