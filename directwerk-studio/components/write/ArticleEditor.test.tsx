import {screen, waitFor} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import userEvent from '@testing-library/user-event'
import {afterEach, describe, expect, it, vi} from 'vitest'

import ArticleEditor from '@/components/write/ArticleEditor'
import {getMyEffectiveRights} from '@/lib/api/tenantSettingsApi'
import {useOptionalMe} from '@/lib/auth/MeProvider'
import type {EffectiveRights} from '@directwerk/api/types'

const mockRouter = {replace: vi.fn()}
vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

vi.mock('next/navigation', () => ({useRouter: () => mockRouter}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/site/SiteConfigProvider', () => ({
    useSiteConfig: () => ({
        enabledModules: [],
        emailNotifyAvailable: false,
        publicSiteUrl: null,
        publicRssUrl: null,
    }),
}))
vi.mock('@/lib/auth/MeProvider', () => ({
    useOptionalMe: vi.fn().mockReturnValue(null),
}))
vi.mock('@/lib/api/tenantSettingsApi', () => ({
    getMyEffectiveRights: vi.fn(async (_host: string): Promise<EffectiveRights | null> => null),
}))

const newsCategory = {id: 1, slug: 'news', name: 'News'}
const baseArticle = {
    id: 1,
    slug: 'beitrag',
    title: 'Beitrag',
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
    categories: [] as Array<typeof newsCategory>,
    newsletterLists: [],
}
const getArticle = vi.fn().mockResolvedValue({...baseArticle})
const updateArticle = vi.fn().mockResolvedValue({...baseArticle})
const listPublicLevels = vi.fn().mockResolvedValue([
    {id: 1, slug: 'fan', title: 'Fan', sortOrder: 10},
    {id: 2, slug: 'supporter', title: 'Supporter', sortOrder: 20},
])

const replaceArticleCategories = vi
    .fn()
    .mockResolvedValue({...baseArticle, categories: [newsCategory]})

const createArticle = vi
    .fn()
    .mockResolvedValue({...baseArticle, id: 2, title: 'Ohne Titel'})

vi.mock('@/lib/api/writeApi', () => ({
    getArticle: (...args: unknown[]) => getArticle(...args),
    updateArticle: (...args: unknown[]) => updateArticle(...args),
    createArticle: (...args: unknown[]) => createArticle(...args),
    listArticles: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/lib/api/subscriptionApi', () => ({
    listPublicLevels: (...args: unknown[]) => listPublicLevels(...args),
}))
vi.mock('@/lib/api/catalogApi', () => ({
    listCategories: vi.fn().mockResolvedValue([
        {id: 1, slug: 'news', name: 'News', parentId: null, active: true},
    ]),
    replaceArticleCategories: (...args: unknown[]) => replaceArticleCategories(...args),
    replaceArticleNewsletterLists: vi.fn().mockImplementation(async () => ({
        ...baseArticle,
        categories: [newsCategory],
    })),
}))
vi.mock('@/lib/api/newsletterListsApi', () => ({
    listNewsletterLists: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/lib/api/mediaApi', () => ({
    getMediaUploadLimits: vi.fn().mockResolvedValue(null),
    listMedia: vi.fn().mockResolvedValue([]),
    getMediaPreviewUrl: vi.fn().mockResolvedValue('https://cdn.example/preview.jpg'),
}))

describe('ArticleEditor tagging', () => {
    it('sends an explicit signal when removing the hero asset', async () => {
        const user = userEvent.setup()
        updateArticle.mockClear()
        getArticle.mockResolvedValueOnce({...baseArticle, heroAssetId: 12})
        renderWithLocale(<ArticleEditor articleId={1} />)

        await user.click(await screen.findByRole('button', {name: 'Titelbild entfernen'}))
        await user.click(screen.getByRole('button', {name: 'Speichern'}))

        await waitFor(() =>
            expect(updateArticle).toHaveBeenCalledWith(
                1,
                // #707 review: a cleared excerpt/SEO description must travel as an empty
                // string; dropping the key made the API keep the old value.
                expect.objectContaining({
                    clearHeroAsset: true,
                    excerpt: '',
                    seoDescription: '',
                }),
            ),
        )
    })

    it('persists selected categories on save', async () => {
        const user = userEvent.setup()
        renderWithLocale(<ArticleEditor articleId={1} />)

        await waitFor(() => expect(screen.getByLabelText('News')).toBeInTheDocument())
        await user.click(screen.getByLabelText('News'))
        await user.click(screen.getByRole('button', {name: 'Speichern'}))

        await waitFor(() =>
            expect(replaceArticleCategories).toHaveBeenCalledWith(1, [1]),
        )
    })

    it('locks sidebar hero and classification controls when status excludes EDIT', async () => {
        getArticle.mockResolvedValueOnce({
            ...baseArticle,
            status: 'SCHEDULED',
            availableActions: ['UNPUBLISH', 'DELETE'],
        })
        renderWithLocale(<ArticleEditor articleId={1} />)

        await waitFor(() => expect(screen.getByLabelText('News')).toBeInTheDocument())
        expect(screen.getByLabelText('News')).toBeDisabled()
        expect(screen.getByLabelText(/Bild hochladen/)).toBeDisabled()
    })

    it('creates a new article and persists its tags', async () => {
        const user = userEvent.setup()
        createArticle.mockClear()
        replaceArticleCategories.mockClear()
        renderWithLocale(<ArticleEditor />)

        await user.click(await screen.findByRole('button', {name: 'Speichern'}))

        await waitFor(() =>
            expect(createArticle).toHaveBeenCalledWith(
                expect.objectContaining({slug: 'beitrag'}),
            ),
        )
        await waitFor(() =>
            expect(replaceArticleCategories).toHaveBeenCalledWith(2, []),
        )
    })

    it('removes the new-article entry when a dirty create redirects to the editor', async () => {
        const user = userEvent.setup()
        createArticle.mockClear()
        replaceArticleCategories.mockClear()
        mockRouter.replace.mockClear()
        mockRouter.replace.mockImplementation((href: string) =>
            window.history.replaceState(null, '', href),
        )
        window.history.replaceState(null, '', '/previous')
        window.history.pushState({page: 'editor'}, '', '/write/articles/new')
        const {unmount} = renderWithLocale(<ArticleEditor />)

        await user.type(await screen.findByPlaceholderText('Titel eingeben…'), 'Neu')
        await waitFor(() =>
            expect(window.history.state).toMatchObject({__directwerkDirtyGuard: true}),
        )
        await user.click(screen.getByRole('button', {name: 'Speichern'}))

        await waitFor(() =>
            expect(mockRouter.replace).toHaveBeenCalledWith('/de/write/articles/2'),
        )
        await waitFor(() => expect(window.location.pathname).toBe('/de/write/articles/2'))

        unmount()
        window.history.back()
        await waitFor(() => expect(window.location.pathname).toBe('/previous'))
        mockRouter.replace.mockReset()
    })

    it('disables Mindest-Stufe for free articles', async () => {
        renderWithLocale(<ArticleEditor articleId={1} />)

        await waitFor(() => expect(screen.getByRole('combobox')).toBeDisabled())
        expect(
            screen.getByText(/Nur relevant für kostenpflichtige Inhalte/),
        ).toBeInTheDocument()
    })

    it('offers the level catalog when the article is paid', async () => {
        getArticle.mockResolvedValueOnce({...baseArticle, accessPolicy: 'PAID'})
        renderWithLocale(<ArticleEditor articleId={1} />)

        expect(
            await screen.findByRole('option', {name: 'Öffentlich / Keine Mindeststufe'}),
        ).toBeInTheDocument()
        expect(screen.getByRole('option', {name: 'Fan (10)'})).toBeInTheDocument()
    })

    it('redirects to login instead of showing AUTH_REQUIRED when loading fails with auth expiry', async () => {
        mockRouter.replace.mockClear()
        getArticle.mockRejectedValueOnce(new Error('AUTH_REQUIRED'))

        renderWithLocale(<ArticleEditor articleId={1} />)

        await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/login'))
        expect(screen.queryByText('AUTH_REQUIRED')).not.toBeInTheDocument()
    })
})

describe('ArticleEditor RBAC', () => {
    afterEach(() => {
        vi.mocked(useOptionalMe).mockReturnValue(null)
        vi.mocked(getMyEffectiveRights).mockResolvedValue(null as unknown as EffectiveRights)
    })

    it('locks fields and publish for foreign content under own-only rights', async () => {
        vi.mocked(useOptionalMe).mockReturnValue({
            userId: 5,
            email: 'editor@example.com',
            name: 'Editor',
            roles: ['EDITOR'],
            tenantId: 1,
        })
        vi.mocked(getMyEffectiveRights).mockResolvedValue({
            userId: 5,
            roles: ['EDITOR'],
            restrictions: [
                {entityType: 'ARTICLE', operation: 'UPDATE', scope: 'OTHERS_ONLY'},
                {entityType: 'ARTICLE', operation: 'PUBLISH', scope: 'DENY'},
            ],
            effective: {
                ARTICLE: {UPDATE: 'OWN_ONLY', PUBLISH: 'DENIED', DELETE: 'FULL'},
            },
        })
        getArticle.mockResolvedValueOnce({...baseArticle, createdBy: 99})
        renderWithLocale(<ArticleEditor articleId={1} />)

        await waitFor(() => expect(screen.getByPlaceholderText('Titel eingeben…')).toBeDisabled())
        expect(
            screen.getByText(/Du kannst nur eigene Beiträge bearbeiten/),
        ).toBeInTheDocument()
        expect(screen.getAllByRole('button', {name: 'Veröffentlichen'})[0]).toBeDisabled()
    })
})
