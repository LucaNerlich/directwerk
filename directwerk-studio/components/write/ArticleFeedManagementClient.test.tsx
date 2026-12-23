import {screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {cleanup} from '@testing-library/react'

import ArticleFeedManagementClient from '@/components/write/ArticleFeedManagementClient'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import type {ArticleFeedAdminView, Me, SiteConfig} from '@directwerk/api/types'
import {MeProvider} from '@/lib/auth/MeProvider'
import {SiteConfigProvider} from '@/lib/site/SiteConfigProvider'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

const mockRouter = {replace: vi.fn()}
vi.mock('next/navigation', () => ({useRouter: () => mockRouter}))
vi.mock('@directwerk/api/tenant', () => ({
    getClientTenantHost: () => 'tenant.test',
}))

const listArticleFeedsMock = vi.fn()
const setArticleFeedEnabledMock = vi.fn()
vi.mock('@/lib/api/subscriptionApi', () => ({
    listArticleFeeds: (...args: unknown[]) => listArticleFeedsMock(...args),
    setArticleFeedEnabled: (...args: unknown[]) => setArticleFeedEnabledMock(...args),
}))

function config(overrides: Partial<SiteConfig> = {}): SiteConfig {
    return {
        tenant: {slug: 'tenant', name: 'Demo'},
        enabledModules: ['ARTICLE_RSS', 'SUBSCRIPTION'],
        branding: {siteTitle: null, primaryColor: null, secondaryColor: null, logoUrl: null, faviconUrl: null},
        publicSiteUrl: 'https://demo.example',
        publicRssUrl: null,
        publicArticleRssUrl: 'https://demo.example/feeds/demo/articles.xml',
        studioHome: 'WRITE_DESK',
        studioDesks: ['WRITE'],
        analytics: null,
        emailNotifyAvailable: false,
        ...overrides,
    }
}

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

const feed = {
    id: 42,
    userId: 7,
    userEmail: 'sub@example.test',
    title: 'Demo Private Feed',
    isDefault: true,
    enabled: true,
    categoryIds: [],
    categories: [],
    createdAt: '2026-07-20T12:00:00Z',
    updatedAt: '2026-07-20T12:00:00Z',
}

function makeFeed(
    id: number,
    overrides: Partial<ArticleFeedAdminView> = {},
): ArticleFeedAdminView {
    return {
        ...feed,
        id,
        title: `Feed ${id}`,
        isDefault: id === 41,
        ...overrides,
    }
}

function page<T>(content: T[]) {
    return {content, totalElements: content.length, page: 0, size: 100}
}

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

describe('ArticleFeedManagementClient', () => {
    it('shows the general feed and subscriber feeds for TENANT_ADMIN', async () => {
        listArticleFeedsMock.mockResolvedValue(page([feed]))

        renderWithLocale(
            <MeProvider me={adminMe}>
                <SiteConfigProvider config={config()}>
                    <ArticleFeedManagementClient />
                </SiteConfigProvider>
            </MeProvider>,
        )

        await waitFor(() =>
            expect(screen.getByText('Allgemeiner Feed')).toBeInTheDocument(),
        )
        expect(screen.getByText('Abonnenten-Feeds')).toBeInTheDocument()
        expect(screen.getAllByText('sub@example.test')).toHaveLength(1)
        expect(
            screen.getByRole('button', {
                name: 'Deaktivieren: Demo Private Feed (sub@example.test)',
            }),
        ).toBeInTheDocument()
        expect(listArticleFeedsMock).toHaveBeenCalledWith(0, 100)
    })

    it('renders the general feed for EDITOR without fetching the admin feed list', async () => {
        listArticleFeedsMock.mockResolvedValue(page([feed]))

        renderWithLocale(
            <MeProvider me={editorMe}>
                <SiteConfigProvider config={config()}>
                    <ArticleFeedManagementClient />
                </SiteConfigProvider>
            </MeProvider>,
        )

        await waitFor(() =>
            expect(screen.getByText('Allgemeiner Feed')).toBeInTheDocument(),
        )
        expect(screen.queryByText('Abonnenten-Feeds')).not.toBeInTheDocument()
        expect(listArticleFeedsMock).not.toHaveBeenCalled()
        expect(
            screen.queryByRole('button', {name: /Aktivieren|Deaktivieren/}),
        ).not.toBeInTheDocument()
    })

    it('ignores a second toggle while the first request is pending', async () => {
        const first = makeFeed(41)
        const second = makeFeed(43)
        let resolveFirst: (value: ArticleFeedAdminView) => void = () => {}
        listArticleFeedsMock.mockResolvedValue(page([first, second]))
        setArticleFeedEnabledMock
            .mockImplementationOnce(
                () => new Promise<ArticleFeedAdminView>((resolve) => {
                    resolveFirst = resolve
                }),
            )
            .mockResolvedValueOnce({...second, enabled: false})

        renderWithLocale(
            <MeProvider me={adminMe}>
                <SiteConfigProvider config={config()}>
                    <ArticleFeedManagementClient />
                </SiteConfigProvider>
            </MeProvider>,
        )

        await waitFor(() =>
            expect(screen.getAllByText('sub@example.test')).toHaveLength(2),
        )
        const firstButton = screen.getByRole('button', {
            name: 'Deaktivieren: Feed 41 (sub@example.test)',
        })
        const secondButton = screen.getByRole('button', {
            name: 'Deaktivieren: Feed 43 (sub@example.test)',
        })
        await userEvent.click(firstButton)
        await waitFor(() =>
            expect(setArticleFeedEnabledMock).toHaveBeenCalledWith(41, false),
        )
        expect(
            screen.getByRole('button', {
                name: 'Arbeiten…: Feed 41 (sub@example.test)',
            }),
        ).toBeDisabled()
        await userEvent.click(secondButton)

        expect(setArticleFeedEnabledMock).toHaveBeenCalledTimes(1)

        resolveFirst({...first, enabled: false})
        await waitFor(() =>
            expect(
                screen.getByRole('button', {
                    name: 'Aktivieren: Feed 41 (sub@example.test)',
                }),
            ).toBeInTheDocument(),
        )
        await userEvent.click(
            screen.getByRole('button', {
                name: 'Deaktivieren: Feed 43 (sub@example.test)',
            }),
        )

        await waitFor(() =>
            expect(setArticleFeedEnabledMock).toHaveBeenLastCalledWith(43, false),
        )
        expect(setArticleFeedEnabledMock).toHaveBeenCalledTimes(2)
    })
})
