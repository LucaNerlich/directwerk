import {cleanup, screen, waitFor} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import NewsletterListClient from '@/components/write/NewsletterListClient'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import type {Me} from '@directwerk/api/types'
import {MeProvider} from '@/lib/auth/MeProvider'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))
vi.mock('next/navigation', () => ({useRouter: () => ({replace: vi.fn()})}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))

const listNewsletterLists = vi.fn()
const createNewsletterList = vi.fn()
vi.mock('@/lib/api/newsletterListsApi', () => ({
    listNewsletterLists: (...args: unknown[]) => listNewsletterLists(...args),
    createNewsletterList: (...args: unknown[]) => createNewsletterList(...args),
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

const list = {
    id: 5,
    slug: 'weekly',
    name: 'Weekly',
    description: null,
    status: 'ACTIVE' as const,
    activeCount: 2,
    pendingCount: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
}

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

describe('NewsletterListClient', () => {
    it('shows the create form for TENANT_ADMIN', async () => {
        listNewsletterLists.mockResolvedValue([list])

        renderWithLocale(
            <MeProvider me={adminMe}>
                <NewsletterListClient />
            </MeProvider>,
        )

        await waitFor(() => expect(screen.getByText('Weekly')).toBeInTheDocument())
        expect(screen.getByRole('button', {name: 'Liste anlegen'})).toBeInTheDocument()
    })

    it('hides the create form for EDITOR while still listing lists', async () => {
        listNewsletterLists.mockResolvedValue([list])

        renderWithLocale(
            <MeProvider me={editorMe}>
                <NewsletterListClient />
            </MeProvider>,
        )

        await waitFor(() => expect(screen.getByText('Weekly')).toBeInTheDocument())
        expect(screen.queryByRole('button', {name: 'Liste anlegen'})).not.toBeInTheDocument()
        expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument()
    })
})
