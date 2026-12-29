'use client'

import {Button as S2Button} from '@react-spectrum/s2/Button'
import {LinkButton} from '@react-spectrum/s2/LinkButton'
import {useCallback, useRef} from 'react'
import type {ComponentProps, MouseEvent, ReactNode, Ref} from 'react'

const VARIANT_MAP = {
    default: {variant: 'primary', fillStyle: undefined},
    outline: {variant: 'secondary', fillStyle: 'outline'},
    secondary: {variant: 'secondary', fillStyle: undefined},
    ghost: {variant: 'secondary', fillStyle: 'outline'},
    destructive: {variant: 'negative', fillStyle: 'outline'},
} as const

const SIZE_MAP = {
    default: 'M',
    sm: 'S',
    lg: 'L',
    icon: 'M',
    'icon-sm': 'S',
    'icon-lg': 'L',
} as const

type Appearance = {
    variant?: keyof typeof VARIANT_MAP
    size?: keyof typeof SIZE_MAP
    className?: string
    children?: ReactNode
}

function appearance({variant = 'default', size = 'default', className}: Appearance) {
    const ghostClass = variant === 'ghost' ? 'dw-btn-ghost' : undefined
    return {
        ...VARIANT_MAP[variant],
        size: SIZE_MAP[size],
        UNSAFE_className: [className, ghostClass].filter(Boolean).join(' ') || undefined,
    }
}

type Props = Omit<ComponentProps<'button'>, 'onClick' | 'disabled'> &
    Appearance & {
        disabled?: boolean
        staticColor?: 'white' | 'black' | 'auto'
        onClick?: ComponentProps<'button'>['onClick']
        ref?: Ref<HTMLButtonElement>
    }

type S2Ref = {UNSAFE_getDOMNode: () => HTMLButtonElement | null} | null

/** Legacy-named wrapper around the S2 Button; new code can import S2 directly. */
function Button({
    variant,
    size,
    disabled,
    onClick,
    staticColor,
    className,
    children,
    ref,
    ...rest
}: Props): React.JSX.Element {
    const nodeRef = useRef<HTMLButtonElement | null>(null)
    const setRef = useCallback(
        (node: S2Ref) => {
            const element = node?.UNSAFE_getDOMNode() ?? null
            nodeRef.current = element
            if (typeof ref === 'function') {
                ref(element)
            } else if (ref) {
                ref.current = element
            }
        },
        [ref],
    )

    return (
        <S2Button
            {...(rest as Record<string, unknown>)}
            {...appearance({variant, size, className})}
            isDisabled={disabled}
            staticColor={staticColor}
            data-slot="button"
            onPress={
                onClick !== undefined
                    ? (event) => {
                          const domEvent = Object.assign(Object.create(event), {
                              currentTarget: nodeRef.current,
                              target: event.target ?? nodeRef.current,
                              nativeEvent: event,
                          })
                          onClick(domEvent as MouseEvent<HTMLButtonElement>)
                      }
                    : undefined
            }
            ref={setRef}
        >
            {children}
        </S2Button>
    )
}

type ButtonLinkProps = Omit<
    ComponentProps<typeof LinkButton>,
    'href' | 'variant' | 'size' | 'children' | 'className'
> &
    Appearance & {
        href: string
        onClick?: ComponentProps<'a'>['onClick']
    }

function ButtonLink({
    variant,
    size,
    className,
    children,
    onClick,
    onPress,
    ...rest
}: ButtonLinkProps): React.JSX.Element {
    return (
        <LinkButton
            {...appearance({variant, size, className})}
            onPress={(event) => {
                onPress?.(event)
                onClick?.(event as unknown as MouseEvent<HTMLAnchorElement>)
            }}
            {...rest}
        >
            {children}
        </LinkButton>
    )
}

export {Button, ButtonLink, type ButtonLinkProps}
