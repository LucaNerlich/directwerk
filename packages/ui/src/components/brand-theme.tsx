'use client'

import type {CSSProperties, ReactNode} from 'react'

const HEX_COLOR = /^#[0-9a-f]{6}$/i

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
        ...(secondaryHex !== null &&
        secondaryHex !== undefined &&
        HEX_COLOR.test(secondaryHex)
            ? {'--secondary': secondaryHex}
            : {}),
    } as CSSProperties

    return (
        <div className={className} style={style}>
            {children}
        </div>
    )
}
