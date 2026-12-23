import {cleanup, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import NewsletterListPicker from '@/components/write/NewsletterListPicker'
import type {Me} from '@directwerk/api/types'
import {MeProvider} from '@/lib/auth/MeProvider'
import {renderWithLocale} from '@/lib/i18n/testUtils'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

const adminMe: Me = {
    userId: 1,
    email: 'admin@example.test',
    name: 'Admin',
    roles: ['TENANT_ADMIN'],
    tenantId: 1,
}

const editorMe: Me = {
    userId: 2,
    email: 'editor@example.test',
    name: 'Editor',
    roles: ['EDITOR'],
    tenantId: 1,
}

afterEach(cleanup)

describe('NewsletterListPicker', () => {
    it('offers the create-list link to TENANT_ADMIN when there are no lists', () => {
        renderWithLocale(
            <MeProvider me={adminMe}>
                <NewsletterListPicker lists={[]} onChange={() => undefined} selectedListIds={new Set()} />
            </MeProvider>,
        )

        expect(screen.getByRole('link', {name: 'Liste anlegen'})).toHaveAttribute(
            'href',
            '/de/write/lists',
        )
    })

    it('hides the create-list link from EDITOR', () => {
        renderWithLocale(
            <MeProvider me={editorMe}>
                <NewsletterListPicker lists={[]} onChange={() => undefined} selectedListIds={new Set()} />
            </MeProvider>,
        )

        expect(screen.getByText(/Keine Listen angelegt/)).toBeInTheDocument()
        expect(screen.queryByRole('link', {name: 'Liste anlegen'})).not.toBeInTheDocument()
    })
})
