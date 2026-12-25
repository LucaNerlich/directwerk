'use client'

import {
    SideNav,
    SideNavItem,
    SideNavItemContent,
    SideNavItemLink,
} from '@react-spectrum/s2/SideNav'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {usePathname} from 'next/navigation'

import type {NavigationItem} from '@directwerk/ui/lib/navigation'

const NAV_ITEMS: readonly NavigationItem[] = [
    {href: '/', label: 'Overview'},
    {href: '/tenants', label: 'Tenants'},
    {href: '/admins', label: 'Platform admins'},
    {href: '/audit', label: 'Audit log'},
    {href: '/jobs', label: 'Jobs'},
] as const

function isActivePath(pathname: string, href: string): boolean {
    if (href === '/') {
        return pathname === '/'
    }
    return pathname === href || pathname.startsWith(`${href}/`)
}

const navStyle = style({width: 'full'})

/**
 * Renders the platform administration navigation.
 */
export default function AdminSideNav(): React.JSX.Element {
    const pathname = usePathname()
    const activeHref = NAV_ITEMS.find((item) => isActivePath(pathname, item.href))?.href ?? null

    return (
        <nav aria-label="Main navigation">
            <SideNav selectedRoute={activeHref} styles={navStyle}>
            {NAV_ITEMS.map((item) => (
                <SideNavItem href={item.href} id={item.href} key={item.href} textValue={item.label}>
                    <SideNavItemContent>
                        <SideNavItemLink>{item.label}</SideNavItemLink>
                    </SideNavItemContent>
                </SideNavItem>
            ))}
            </SideNav>
        </nav>
    )
}
