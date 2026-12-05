import {cleanup, render, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import NewsletterListSubscribePage from '@/app/[lang]/newsletter/[slug]/page'

const fetchPublicNewsletterListServer = vi.fn()
const getTenantHost = vi.fn()

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND')
    },
}))
vi.mock('@/lib/site/getTenantHost', () => ({
    getTenantHost: (...args: unknown[]) => getTenantHost(...args),
}))
vi.mock('@/lib/site/fetchPublicContentServer', () => ({
    fetchPublicNewsletterListServer: (...args: unknown[]) =>
        fetchPublicNewsletterListServer(...args),
}))
vi.mock('@/components/newsletter/NewsletterSubscribePageClient', () => ({
    default: ({list, slug}: {list: unknown; slug: string}) => (
        <p data-testid="newsletter-shell">{`${slug}:${list === null ? 'null' : 'list'}`}</p>
    ),
}))

describe('NewsletterListSubscribePage', () => {
    it('renders notFound when the list definitively does not exist', async () => {
        getTenantHost.mockResolvedValue('tenant.example')
        fetchPublicNewsletterListServer.mockResolvedValue(null)

        await expect(
            NewsletterListSubscribePage({
                params: Promise.resolve({lang: 'de', slug: 'weekly'}),
            }),
        ).rejects.toThrow('NEXT_NOT_FOUND')
    })

    it('renders the client shell when the lookup fails', async () => {
        getTenantHost.mockResolvedValue('tenant.example')
        fetchPublicNewsletterListServer.mockRejectedValue(
            Object.assign(new Error('feature disabled'), {status: 403}),
        )

        render(
            await NewsletterListSubscribePage({
                params: Promise.resolve({lang: 'de', slug: 'weekly'}),
            }),
        )

        expect(screen.getByTestId('newsletter-shell')).toHaveTextContent('weekly:null')
    })

    it('renders notFound for an unsupported locale', async () => {
        await expect(
            NewsletterListSubscribePage({
                params: Promise.resolve({lang: 'fr', slug: 'weekly'}),
            }),
        ).rejects.toThrow('NEXT_NOT_FOUND')
    })
})
