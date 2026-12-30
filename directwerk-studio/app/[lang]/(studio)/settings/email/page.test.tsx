import {cleanup, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import EmailTemplatesPage from '@/app/[lang]/(studio)/settings/email/page'
import type {SiteConfig} from '@directwerk/api/types'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {SiteConfigProvider} from '@/lib/site/SiteConfigProvider'

vi.mock('@/components/settings/EmailTemplatesClient', () => ({
    default: ({notice}: {notice?: React.ReactNode}) => (
        <div data-testid="email-templates-client">{notice}</div>
    ),
}))

function config(enabledModules: string[], emailNotifyAvailable: boolean): SiteConfig {
    return {
        tenant: {slug: 'tenant', name: 'Tenant'},
        enabledModules,
        branding: {
            siteTitle: null,
            primaryColor: null,
            secondaryColor: null,
            logoUrl: null,
            faviconUrl: null,
        },
        publicSiteUrl: 'http://localhost:3000',
        publicRssUrl: null,
        publicArticleRssUrl: null,
        studioHome: 'PODCAST_DESK',
        studioDesks: ['PODCAST'],
        analytics: null,
        emailNotifyAvailable,
    }
}

afterEach(cleanup)

describe('EmailTemplatesPage', () => {
    it('renders an empty state with the English header when EMAIL_NOTIFY is off', () => {
        renderWithLocale(
            <SiteConfigProvider config={config([], false)}>
                <EmailTemplatesPage />
            </SiteConfigProvider>,
            {lang: 'en'},
        )

        expect(screen.getByRole('heading', {name: 'Email templates'})).toBeInTheDocument()
        expect(screen.getByText('Email templates unavailable')).toBeInTheDocument()
        expect(
            screen.getByText('The EMAIL_NOTIFY module is not active for this tenant.'),
        ).toBeInTheDocument()
        expect(screen.queryByTestId('email-templates-client')).not.toBeInTheDocument()
    })

    it('passes the platform-disabled notice to the client when the module is active', () => {
        renderWithLocale(
            <SiteConfigProvider config={config(['EMAIL_NOTIFY'], false)}>
                <EmailTemplatesPage />
            </SiteConfigProvider>,
            {lang: 'en'},
        )

        expect(screen.getByTestId('email-templates-client')).toHaveTextContent(
            'Email delivery is disabled on the platform.',
        )
    })
})
