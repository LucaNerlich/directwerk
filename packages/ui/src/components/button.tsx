'use client'

import {Button as S2Button} from '@react-spectrum/s2/Button'
import {LinkButton} from '@react-spectrum/s2/LinkButton'
import {useCallback, useRef} from 'react'
import type {ComponentProps, ReactNode, Ref} from 'react'

type LegacyVariant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'
type LegacySize = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg'

type S2ButtonVariant = 'primary' | 'secondary' | 'accent' | 'negative' | 'premium' | 'genai'

const VARIANT_MAP: Record<LegacyVariant, {variant: S2ButtonVariant; fillStyle?: 'fill' | 'outline'}> = {
    default: {variant: 'primary'},
    outline: {variant: 'secondary', fillStyle: 'outline'},
    secondary: {variant: 'secondary'},
    ghost: {variant: 'secondary', fillStyle: 'outline'},
    destructive: {variant: 'negative', fillStyle: 'outline'},
    link: {variant: 'secondary', fillStyle: 'outline'},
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
    staticColor?: 'white' | 'black' | 'auto'
    onClick?: ComponentProps<'button'>['onClick']
    onPress?: (event: unknown) => void
    children?: ReactNode
    className?: string
    title?: string
    ref?: Ref<HTMLButtonElement>
}

/** Legacy-named wrapper around the S2 Button; new code can import S2 directly. */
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
    staticColor,
    className,
    children,
    ref,
    ...rest
}: Props): React.JSX.Element {
    const nodeRef = useRef<HTMLElement | null>(null)
    const setRef = useCallback(
        (node: unknown) => {
            const element =
                node && typeof node === 'object'
                    ? 'UNSAFE_getDOMNode' in node &&
                      typeof (node as {UNSAFE_getDOMNode?: unknown}).UNSAFE_getDOMNode === 'function'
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
    const isLegacyVariant = variant in VARIANT_MAP
    const mapped = isLegacyVariant
        ? VARIANT_MAP[variant as LegacyVariant]
        : {variant: variant as S2ButtonVariant, fillStyle}
    const ghostClass = variant === 'ghost' || variant === 'link' ? 'dw-btn-ghost' : undefined
    const mergedClassName = [className, ghostClass].filter(Boolean).join(' ') || undefined
    const common = {
        variant: mapped.variant,
        fillStyle: fillStyle ?? mapped.fillStyle,
        size: SIZE_MAP[size],
        isDisabled: isDisabled ?? disabled,
        isPending: isPending ?? pending,
        staticColor,
        UNSAFE_className: mergedClassName,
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
                          onClick(
                              domEvent as ComponentProps<'button'>['onClick'] extends (e: infer E) => unknown
                                  ? E
                                  : never,
                          )
                      }
                  }
                : undefined,
    }

    if (typeof (rest as {href?: unknown}).href === 'string') {
        return (
            <LinkButton
                href={(rest as {href: string}).href}
                {...(rest as Record<string, unknown>)}
                {...common}
                ref={setRef as never}
            >
                {children}
            </LinkButton>
        )
    }

    return (
        <S2Button {...(rest as Record<string, unknown>)} {...common} ref={setRef as never}>
            {children}
        </S2Button>
    )
}

export {Button}
