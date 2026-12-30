'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {stripLangPrefix} from '@/lib/i18n/paths'
import type {NavigationItem} from '@/lib/studio/navigation'
import {usePathname} from 'next/navigation'

export const subnavTabStyle = style({
    display: 'inline-flex',
    minHeight: 36,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderStyle: 'solid',
    paddingX: 12,
    paddingY: 8,
    font: 'body-sm',
    textDecoration: 'none',
    borderColor: {
        default: 'transparent',
        isActive: 'accent-900',
    },
    color: {
        default: 'neutral-subdued',
        isActive: 'neutral',
    },
    fontWeight: {
        default: 'normal',
        isActive: 'bold',
    },
})

export interface SubnavTabItem {
    href: string
    label: string
    active: boolean
}

export function SubnavTabs({
    ariaLabel,
    items,
}: {
    ariaLabel: string
    items: SubnavTabItem[]
}): React.JSX.Element {
    return (
        <nav aria-label={ariaLabel}>
            <ul className={style({marginBottom: 0, display: 'flex', flexWrap: 'wrap', gap: 4})}>
                {items.map((item) => (
                    <li key={item.href}>
                        <LocaleLink
                            aria-current={item.active ? 'page' : undefined}
                            className={subnavTabStyle({isActive: item.active}) + ' dw-focus-ring'}
                            href={item.href}
                        >
                            {item.label}
                        </LocaleLink>
                    </li>
                ))}
            </ul>
        </nav>
    )
}

function isActivePath(pathname: string, href: string): boolean {
    const path = stripLangPrefix(pathname)
    if (href === '/manage' || href === '/media') {
        return path === href
    }
    return path === href || path.startsWith(`${href}/`)
}

export default function HubSubnav({
    ariaLabel,
    items,
}: {
    ariaLabel: string
    items: NavigationItem[]
}): React.JSX.Element {
    const pathname = usePathname()

    return (
        <SubnavTabs
            ariaLabel={ariaLabel}
            items={items.map((item) => ({
                href: item.href,
                label: item.label,
                active: isActivePath(pathname, item.href),
            }))}
        />
    )
}
