'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {stripLangPrefix} from '@/lib/i18n/paths'
import type {NavigationItem} from '@/lib/studio/navigation'
import {usePathname} from 'next/navigation'

const tabStyle = style({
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
        <nav aria-label={ariaLabel} className={style({borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-300'})}>
            <ul className={style({marginBottom: 0, display: 'flex', flexWrap: 'wrap', gap: 4})}>
                {items.map((item) => {
                    const active = isActivePath(pathname, item.href)
                    return (
                        <li key={item.href}>
                            <LocaleLink
                                aria-current={active ? 'page' : undefined}
                                className={tabStyle({isActive: active})}
                                href={item.href}
                            >
                                {item.label}
                            </LocaleLink>
                        </li>
                    )
                })}
            </ul>
        </nav>
    )
}
