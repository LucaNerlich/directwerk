'use client'

import type {CSSProperties, ReactNode} from 'react'

const HEX_COLOR = /^#[0-9a-f]{6}$/i

function linearizeChannel(channel: number): number {
    const c = channel / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function relativeLuminance(hex: string): number {
    const red = Number.parseInt(hex.slice(1, 3), 16)
    const green = Number.parseInt(hex.slice(3, 5), 16)
    const blue = Number.parseInt(hex.slice(5, 7), 16)
    return (
        0.2126 * linearizeChannel(red) +
        0.7152 * linearizeChannel(green) +
        0.0722 * linearizeChannel(blue)
    )
}

function foregroundFor(hex: string): string {
    // #329: #171717 only reaches 4.5:1 from L >= ~0.214, leaving mid-tone primaries (e.g.
    // #777777) below AA. Pure black clears AA at every luminance the light branch is chosen for.
    return relativeLuminance(hex) > 0.179 ? '#000000' : '#ffffff'
}

export default function BrandTheme({
    primaryHex,
    secondaryHex,
    children,
    className,
}: {
    primaryHex?: string | null
    secondaryHex?: string | null
    children: ReactNode
    className?: string
}): React.JSX.Element {
    const primary =
        primaryHex !== null && primaryHex !== undefined && HEX_COLOR.test(primaryHex)
            ? primaryHex
            : '#3f352b'
    const secondary =
        secondaryHex !== null && secondaryHex !== undefined && HEX_COLOR.test(secondaryHex)
            ? secondaryHex
            : '#3d6b78'
    const style = {
        // New brand variables for custom app CSS.
        '--dw-primary': primary,
        '--dw-secondary': secondary,
        // Legacy brand variables kept until the remaining Tailwind apps are migrated.
        '--primary': primary,
        '--ring': primary,
        '--sidebar-primary': primary,
        '--primary-foreground': foregroundFor(primary),
        '--sidebar-primary-foreground': foregroundFor(primary),
        ...(secondaryHex !== null &&
        secondaryHex !== undefined &&
        HEX_COLOR.test(secondaryHex)
            ? {
                  '--secondary': secondaryHex,
                  '--secondary-foreground': foregroundFor(secondaryHex),
              }
            : {}),
    } as CSSProperties

    return (
        <div className={className} style={style}>
            {children}
        </div>
    )
}
