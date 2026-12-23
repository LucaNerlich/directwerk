import {screen, waitFor} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {describe, expect, it, vi} from 'vitest'

import WriteDeskClient from '@/components/write/WriteDeskClient'
import type {ArticleDetail, Me} from '@directwerk/api/types'
import {listCategories} from '@/lib/api/catalogApi'
import {listArticles} from '@/lib/api/writeApi'
import {MeProvider} from '@/lib/auth/MeProvider'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

vi.mock('next/navigation', () => ({useRouter: () => ({replace: vi.fn()})}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/api/writeApi', () => ({
    listArticles: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/lib/api/catalogApi', () => ({
    listCategories: vi.fn().mockResolvedValue([]),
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

describe('WriteDeskClient', () => {
    it('guides first-run setup toward creating an article', async () => {
        renderWithLocale(<WriteDeskClient />)
        await waitFor(() =>
            expect(screen.getByRole('heading', {name: 'Inhalte erstellen'})).toBeInTheDocument(),
        )
        expect(screen.getByText('So entsteht ein Beitrag')).toBeInTheDocument()
        expect(screen.getAllByRole('button', {name: 'Neuer Beitrag'})[0]).toHaveAttribute(
            'href', '/de/write/articles/new',
        )
    })

    it('offers the admin-only category creation step to TENANT_ADMIN', async () => {
        renderWithLocale(
            <MeProvider me={adminMe}>
                <WriteDeskClient />
            </MeProvider>,
        )
        const createButtons = await screen.findAllByRole('button', {name: 'Kategorie anlegen'})
        expect(createButtons[0]).toHaveAttribute(
            'href', '/de/manage/categories/new',
        )
    })

    it('hides the admin-only category creation step from EDITOR', async () => {
        renderWithLocale(
            <MeProvider me={editorMe}>
                <WriteDeskClient />
            </MeProvider>,
        )
        expect(await screen.findByRole('heading', {name: 'Inhalte erstellen'})).toBeInTheDocument()
        expect(screen.queryByRole('button', {name: 'Kategorie anlegen'})).not.toBeInTheDocument()
    })

    it('links to all articles when more than five drafts exist', async () => {
        vi.mocked(listCategories).mockResolvedValueOnce([])
        const drafts: ArticleDetail[] = Array.from({length: 6}, (_, index) => ({
            id: index + 1,
            slug: `article-${index + 1}`,
            title: `Article ${index + 1}`,
            status: 'DRAFT',
            accessPolicy: 'FREE',
            publishedAt: null,
            body: null,
            excerpt: null,
            seoDescription: null,
            heroAssetId: null,
            heroImageUrl: null,
            requiredLevelSortOrder: null,
            scheduledAt: null,
            emailNotifiedAt: null,
            createdBy: null,
            categories: [],
            newsletterLists: [],
            availableActions: [],
        }))
        vi.mocked(listArticles).mockResolvedValueOnce(drafts)

        renderWithLocale(<WriteDeskClient />)
        await waitFor(() =>
            expect(screen.getByRole('link', {name: 'Alle Beiträge anzeigen'})).toHaveAttribute(
                'href', '/de/write/articles',
            ),
        )
    })
})
