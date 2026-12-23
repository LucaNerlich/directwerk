import {screen, waitFor} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {describe, expect, it, vi} from 'vitest'

import FormatListClient from '@/components/podcast/FormatListClient'
import {listFormats} from '@/lib/api/catalogApi'
import type {Me} from '@directwerk/api/types'
import {MeProvider} from '@/lib/auth/MeProvider'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

vi.mock('next/navigation', () => ({useRouter: () => ({replace: vi.fn()})}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/api/catalogApi', () => ({
    listFormats: vi.fn().mockResolvedValue([
        {
            id: 1,
            slug: 'interview',
            name: 'Interview',
            active: true,
            description: null,
            requiredLevelSortOrder: null,
            sortOrder: 0,
        },
    ]),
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

describe('FormatListClient', () => {
    it('renders loaded formats with admin create links for TENANT_ADMIN', async () => {
        renderWithLocale(
            <MeProvider me={adminMe}>
                <FormatListClient />
            </MeProvider>,
        )
        await waitFor(() => expect(screen.getByText('Interview')).toBeInTheDocument())
        expect(screen.getByRole('button', {name: /Neues Format/})).toHaveAttribute(
            'href', '/de/podcast/formats/new',
        )
    })

    it('hides create and edit links for EDITOR', async () => {
        vi.mocked(listFormats).mockResolvedValueOnce([
            {
                id: 1,
                slug: 'interview',
                name: 'Interview',
                active: true,
                description: null,
                requiredLevelSortOrder: null,
                coverAssetId: null,
                sortOrder: 0,
            },
        ])
        renderWithLocale(
            <MeProvider me={editorMe}>
                <FormatListClient />
            </MeProvider>,
        )
        await waitFor(() => expect(screen.getByText('Interview')).toBeInTheDocument())
        expect(screen.queryByRole('button', {name: /Neues Format/})).not.toBeInTheDocument()
        expect(
            screen.queryByRole('link', {name: /Formate anlegen|Erstes Format anlegen/}),
        ).not.toBeInTheDocument()
        expect(screen.queryByRole('link', {name: 'Interview'})).not.toBeInTheDocument()
    })
})
