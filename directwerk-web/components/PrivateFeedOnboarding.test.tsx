import {cleanup, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import PrivateFeedOnboarding from '@/components/PrivateFeedOnboarding'
import {TestLocale} from '@/lib/i18n/testWrapper'
import {SiteConfigProvider} from '@/lib/site/SiteConfigProvider'
import {makeSiteConfig, makeSubscriberFeed} from '@/lib/test/fixtures'

const listMyFeedsMock = vi.fn()
const listMyArticleFeedsMock = vi.fn()
const useSubscriberAuthMock = vi.fn()

vi.mock('@/lib/api/client', () => ({
    listMyFeeds: (...args: unknown[]) => listMyFeedsMock(...args),
    listMyArticleFeeds: (...args: unknown[]) => listMyArticleFeedsMock(...args),
}))

vi.mock('@/lib/auth/useSubscriberAuth', () => ({
    useSubscriberAuth: () => useSubscriberAuthMock(),
}))

vi.mock('@/lib/tenant/clientHost', () => ({
    getWebClientTenantHost: () => 'tenant.example',
}))

vi.mock('next/navigation', () => ({
    usePathname: () => '/de/feeds',
    useRouter: () => ({replace: vi.fn(), push: vi.fn()}),
}))

vi.mock('@directwerk/api/auth/useAuthRequired', () => ({
    useAuthRequired: () => () => false,
}))

function renderOnboarding(
    modules: string[],
    variant: 'full' | 'compact' = 'full',
): ReturnType<typeof render> {
    return render(
        <TestLocale>
            <SiteConfigProvider config={makeSiteConfig({enabledModules: modules})}>
                <PrivateFeedOnboarding enabled variant={variant} />
            </SiteConfigProvider>
        </TestLocale>,
    )
}

beforeEach(() => {
    listMyFeedsMock.mockReset()
    listMyArticleFeedsMock.mockReset()
    useSubscriberAuthMock.mockReturnValue({isAuthenticated: true})
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

describe('PrivateFeedOnboarding', () => {
    it('renders nothing when RSS modules are off', () => {
        const {container} = renderOnboarding([])
        expect(container).toBeEmptyDOMElement()
    })

    it('renders nothing and fetches nothing when SUBSCRIPTION is off', () => {
        const {container} = renderOnboarding(['PODCAST_RSS', 'ARTICLE_RSS'])

        expect(container).toBeEmptyDOMElement()
        expect(listMyFeedsMock).not.toHaveBeenCalled()
        expect(listMyArticleFeedsMock).not.toHaveBeenCalled()
    })

    it('shows private podcast URL, app checklist, and howto when ready', async () => {
        listMyFeedsMock.mockResolvedValue([makeSubscriberFeed()])
        renderOnboarding(['PODCAST_RSS', 'SUBSCRIPTION'])

        await waitFor(() => {
            expect(
                screen.getByRole('heading', {name: 'Privaten Feed hinzufügen'}),
            ).toBeInTheDocument()
        })
        expect(screen.getByText('Apple Podcasts')).toBeInTheDocument()
        expect(screen.getByText('Spotify')).toBeInTheDocument()
        expect(screen.getByText('AntennaPod')).toBeInTheDocument()
        expect(
            screen.getByRole('heading', {name: 'So hörst du in der Podcast-App'}),
        ).toBeInTheDocument()
        expect(screen.getByRole('button', {name: /Kopieren/i})).toBeInTheDocument()
        expect(
            screen.getByRole('link', {name: 'Feeds verwalten'}),
        ).toHaveAttribute('href', '/de/feeds?setup=1')
    })

    it('compact variant skips howto and app checklist', async () => {
        listMyFeedsMock.mockResolvedValue([makeSubscriberFeed()])
        renderOnboarding(['PODCAST_RSS', 'SUBSCRIPTION'], 'compact')

        await waitFor(() => {
            expect(
                screen.getByRole('heading', {name: 'Dein privater Feed'}),
            ).toBeInTheDocument()
        })
        expect(screen.queryByText('Apple Podcasts')).not.toBeInTheDocument()
        expect(
            screen.queryByRole('heading', {name: 'So hörst du in der Podcast-App'}),
        ).not.toBeInTheDocument()
        expect(screen.getByRole('button', {name: /Kopieren/i})).toBeInTheDocument()
    })

    it('retries once then shows empty state when no default feed', async () => {
        listMyFeedsMock.mockResolvedValue([])
        renderOnboarding(['PODCAST_RSS', 'SUBSCRIPTION'])

        await waitFor(() => {
            expect(screen.getByText('Privater Feed wird vorbereitet…')).toBeInTheDocument()
        })
        await waitFor(
            () => {
                expect(
                    screen.getByRole('heading', {name: 'Noch kein privater Feed'}),
                ).toBeInTheDocument()
            },
            {timeout: 4000},
        )
        expect(
            screen.getByRole('link', {name: 'Tarife ansehen'}),
        ).toHaveAttribute('href', '/de/pricing')
        expect(listMyFeedsMock.mock.calls.length).toBeGreaterThanOrEqual(2)
    })
})
