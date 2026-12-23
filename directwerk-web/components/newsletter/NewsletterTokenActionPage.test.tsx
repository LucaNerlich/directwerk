import {StrictMode} from 'react'
import {render, screen} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

const confirmNewsletterSubscription = vi.fn()
const unsubscribeFromNewsletter = vi.fn()
vi.mock('@/lib/api/newsletterApi', () => ({
    confirmNewsletterSubscription: (...args: unknown[]) =>
        confirmNewsletterSubscription(...args),
    unsubscribeFromNewsletter: (...args: unknown[]) => unsubscribeFromNewsletter(...args),
}))
vi.mock('next/navigation', () => ({
    useSearchParams: () => new URLSearchParams('token=abc'),
}))
vi.mock('@/lib/i18n/LocaleProvider', () => ({
    useDictionary: () => ({
        newsletter: {
            confirmTitle: 'Newsletter bestätigen',
            confirmLoading: 'Wird bestätigt…',
            confirmOk: 'Newsletter bestätigt.',
            confirmError: 'Bestätigung fehlgeschlagen.',
            unsubscribeTitle: 'Newsletter abbestellen',
            unsubscribeLoading: 'Wird abbestellt…',
            unsubscribeOk: 'Newsletter abbestellt.',
            unsubscribeError: 'Abbestellen fehlgeschlagen.',
            loadingFallback: 'Wird geladen…',
        },
    }),
}))

import {NewsletterTokenActionPage} from './NewsletterTokenActionPage'

describe('NewsletterTokenActionPage', () => {
    it('confirms the token once under StrictMode', async () => {
        confirmNewsletterSubscription.mockResolvedValue(undefined)
        render(
            <StrictMode>
                <NewsletterTokenActionPage action="confirm" />
            </StrictMode>,
        )

        expect(await screen.findByText('Newsletter bestätigt.')).toBeInTheDocument()
        expect(confirmNewsletterSubscription).toHaveBeenCalledTimes(1)
        expect(confirmNewsletterSubscription).toHaveBeenCalledWith({token: 'abc'})
    })
})
