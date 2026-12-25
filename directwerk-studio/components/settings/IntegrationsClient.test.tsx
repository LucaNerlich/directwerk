import {fireEvent, screen, waitFor, within} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {describe, expect, it, vi} from 'vitest'

const disconnectEsp = vi.fn()
const getIntegrationsStatus = vi.fn()
vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))
vi.mock('next/navigation', () => ({useRouter: () => ({replace: vi.fn()})}))
const authRedirect = vi.fn(() => false)
vi.mock('@directwerk/api/auth/useAuthRequired', () => ({
    useAuthRequired: () => authRedirect,
}))
vi.mock('@/lib/api/integrationsApi', () => ({
    connectMailgun: vi.fn(),
    disconnectEsp: (...args: unknown[]) => disconnectEsp(...args),
    getIntegrationsStatus: (...args: unknown[]) => getIntegrationsStatus(...args),
    sendMailgunTest: vi.fn(),
}))

import IntegrationsClient from './IntegrationsClient'

describe('IntegrationsClient disconnect', () => {
    it('does not disconnect Mailgun on the first click', async () => {
        getIntegrationsStatus.mockResolvedValue({
            emailNotify: {
                moduleEnabled: true,
                platformSenderReady: false,
                platformProvider: 'MAILGUN',
                customTemplateCount: 0,
                mailgun: {
                    provider: 'MAILGUN',
                    domain: 'mg.example.com',
                    fromEmail: 'hello@example.com',
                    fromName: 'Hello',
                    region: 'EU',
                    status: 'CONNECTED',
                    connectedAt: '2026-01-01T00:00:00Z',
                    apiKeyConfigured: true,
                },
            },
            analytics: {moduleEnabled: false},
            stripe: {
                status: 'NOT_CONNECTED',
                moduleEnabled: false,
                message: '',
                chargesEnabled: false,
                payoutsEnabled: false,
                detailsSubmitted: false,
            },
        })
        disconnectEsp.mockResolvedValue(undefined)
        renderWithLocale(<IntegrationsClient />)

        fireEvent.click(await screen.findByRole('button', {name: 'Verbindung trennen'}))
        expect(disconnectEsp).not.toHaveBeenCalled()

        const dialog = await screen.findByRole('dialog')
        fireEvent.click(within(dialog).getByRole('button', {name: 'Mailgun trennen'}))
        await waitFor(() => expect(disconnectEsp).toHaveBeenCalled())
    })
})
