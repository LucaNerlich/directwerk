import {cleanup, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'
import type {ReactNode} from 'react'

import {SubnavTabs} from '@/components/studio/HubSubnav'
import {renderWithLocale} from '@/lib/i18n/testUtils'

vi.mock('next/link', () => ({
    default: ({
        children,
        href,
        ...props
    }: {
        children: ReactNode
        href: string
    } & Record<string, unknown>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}))

afterEach(cleanup)

describe('SubnavTabs', () => {
    it('marks the active tab as the current page', () => {
        renderWithLocale(
            <SubnavTabs
                ariaLabel="Settings"
                items={[
                    {href: '/settings/branding', label: 'Branding', active: true},
                    {href: '/settings/domains', label: 'Domains', active: false},
                ]}
            />,
        )

        expect(screen.getByRole('navigation', {name: 'Settings'})).toBeInTheDocument()
        expect(screen.getByRole('link', {name: 'Branding'})).toHaveAttribute(
            'aria-current',
            'page',
        )
        expect(screen.getByRole('link', {name: 'Domains'})).not.toHaveAttribute(
            'aria-current',
        )
    })
})
