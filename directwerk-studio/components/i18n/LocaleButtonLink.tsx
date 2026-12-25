'use client'

import {LinkButton} from '@react-spectrum/s2/LinkButton'
import type {ComponentProps, ReactNode} from 'react'

import {useLocalizedPath} from '@/components/i18n/useLocalizedPath'

type LegacyVariant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'
type LegacySize = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg'

const VARIANT_MAP: Record<LegacyVariant, {variant: 'primary' | 'secondary' | 'negative'; fillStyle?: 'fill' | 'outline'}> = {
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

export default function LocaleButtonLink({
    href,
    variant = 'default',
    size = 'default',
    className,
    type: _type,
    children,
    ...rest
}: Omit<ComponentProps<typeof LinkButton>, 'href' | 'variant' | 'size' | 'children' | 'className'> & {
    href: string
    variant?: LegacyVariant
    size?: LegacySize
    className?: string
    type?: string
    children?: ReactNode
}): React.JSX.Element {
    const localize = useLocalizedPath()
    const mapped = VARIANT_MAP[variant]
    const ghostClass = variant === 'ghost' || variant === 'link' ? 'dw-btn-ghost' : undefined
    const mergedClassName = [className, ghostClass].filter(Boolean).join(' ') || undefined
    return (
        <LinkButton
            UNSAFE_className={mergedClassName}
            fillStyle={mapped.fillStyle}
            href={localize(href)}
            size={SIZE_MAP[size]}
            variant={mapped.variant}
            {...(rest as Record<string, unknown>)}
        >
            {children}
        </LinkButton>
    )
}
