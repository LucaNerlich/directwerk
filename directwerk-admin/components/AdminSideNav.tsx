'use client'

import {
    SideNav,
    SideNavItem,
    SideNavItemContent,
    SideNavItemLink,
} from '@react-spectrum/s2/SideNav'
import Clock from '@react-spectrum/s2/icons/Clock'
import History from '@react-spectrum/s2/icons/History'
import Home from '@react-spectrum/s2/icons/Home'
import UserGroup from '@react-spectrum/s2/icons/UserGroup'
import UserLock from '@react-spectrum/s2/icons/UserLock'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {Text} from '@react-spectrum/s2/Text'
import {usePathname} from 'next/navigation'

const NAV_ITEMS = [
    {href: '/', label: 'Overview', icon: Home},
    {href: '/tenants', label: 'Tenants', icon: UserGroup},
    {href: '/admins', label: 'Platform admins', icon: UserLock},
    {href: '/audit', label: 'Audit log', icon: History},
    {href: '/jobs', label: 'Jobs', icon: Clock},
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
            {NAV_ITEMS.map(({href, icon: Icon, label}) => (
                <SideNavItem href={href} id={href} key={href} textValue={label}>
                    <SideNavItemContent>
                        <SideNavItemLink>
                            <Icon aria-hidden="true" />
                            <Text>{label}</Text>
                        </SideNavItemLink>
                    </SideNavItemContent>
                </SideNavItem>
            ))}
            </SideNav>
        </nav>
    )
}
