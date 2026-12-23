import {screen, waitFor} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import CategoryListClient from '@/components/manage/CategoryListClient'
import {listCategories} from '@/lib/api/catalogApi'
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
    listCategories: vi.fn().mockResolvedValue([
        {id: 1, slug: 'news', name: 'News', parentId: null, active: true},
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

describe('CategoryListClient', () => {
    beforeEach(() => {
        vi.mocked(listCategories).mockReset()
        vi.mocked(listCategories).mockResolvedValue([
            {id: 1, slug: 'news', name: 'News', parentId: null, active: true},
        ])
    })

    it('renders loaded categories', async () => {
        renderWithLocale(
            <MeProvider me={adminMe}>
                <CategoryListClient />
            </MeProvider>,
        )
        await waitFor(() => expect(screen.getByText('News')).toBeInTheDocument())
        expect(screen.getByRole('button', {name: /Neue Kategorie/})).toHaveAttribute(
            'href', '/de/manage/categories/new',
        )
    })

    it('shows an empty state with a create action', async () => {
        vi.mocked(listCategories).mockResolvedValue([])
        renderWithLocale(
            <MeProvider me={adminMe}>
                <CategoryListClient />
            </MeProvider>,
        )
        await waitFor(() =>
            expect(screen.getByText('Noch keine Kategorien')).toBeInTheDocument(),
        )
        expect(screen.getByRole('button', {name: /Erste Kategorie anlegen/})).toHaveAttribute(
            'href', '/de/manage/categories/new',
        )
    })

    it('hides create and edit links for EDITOR', async () => {
        renderWithLocale(
            <MeProvider me={editorMe}>
                <CategoryListClient />
            </MeProvider>,
        )
        await waitFor(() => expect(screen.getByText('News')).toBeInTheDocument())
        expect(screen.queryByRole('button', {name: /Neue Kategorie/})).not.toBeInTheDocument()
        expect(screen.queryByRole('button', {name: /Kategorie anlegen/})).not.toBeInTheDocument()
        expect(screen.queryByRole('link', {name: 'News'})).not.toBeInTheDocument()
    })
})
