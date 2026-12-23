import {fireEvent, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import EmailTemplatesClient from '@/components/settings/EmailTemplatesClient'
import {renderWithLocale} from '@/lib/i18n/testUtils'

const mockRouter = {replace: vi.fn()}
vi.mock('next/navigation', () => ({useRouter: () => mockRouter}))
vi.mock('@directwerk/api/auth/useAuthRequired', () => ({
    useAuthRequired: () => () => false,
}))

const getContentEmailTemplate = vi.fn()
const upsertContentEmailTemplate = vi.fn()

vi.mock('@/lib/api/tenantSettingsApi', () => ({
    getContentEmailTemplate: (...args: unknown[]) => getContentEmailTemplate(...args),
    upsertContentEmailTemplate: (...args: unknown[]) => upsertContentEmailTemplate(...args),
}))

describe('EmailTemplatesClient', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        getContentEmailTemplate.mockResolvedValue(null)
        upsertContentEmailTemplate.mockResolvedValue({
            contentType: 'EPISODE',
            subjectTemplate: 'Neue Folge: {{title}}',
            bodyHtml: '<p>{{title}}</p>',
        })
    })

    it('clears the saved alert when switching content type', async () => {
        const user = userEvent.setup()
        renderWithLocale(<EmailTemplatesClient />)

        fireEvent.change(await screen.findByLabelText('Betreff'), {
            target: {value: 'Neue Folge: {{title}}'},
        })
        fireEvent.change(screen.getByLabelText('HTML-Inhalt'), {
            target: {value: '<p>{{title}}</p>'},
        })
        fireEvent.submit(screen.getByLabelText('Betreff').closest('form') as HTMLFormElement)

        expect(await screen.findByText('Vorlage gespeichert.')).toBeInTheDocument()

        await user.click(screen.getByRole('combobox'))
        await user.click(await screen.findByRole('option', {name: 'Beitrag'}))

        await waitFor(() =>
            expect(getContentEmailTemplate).toHaveBeenCalledWith('ARTICLE'),
        )
        await waitFor(() =>
            expect(screen.queryByText('Vorlage gespeichert.')).not.toBeInTheDocument(),
        )
    })

    it('clears a validation error when switching content type', async () => {
        const user = userEvent.setup()
        renderWithLocale(<EmailTemplatesClient />)

        fireEvent.submit(
            (await screen.findByLabelText('Betreff')).closest('form') as HTMLFormElement,
        )

        expect(
            await screen.findByText('Betreff und Inhalt sind erforderlich.'),
        ).toBeInTheDocument()

        await user.click(screen.getByRole('combobox'))
        await user.click(await screen.findByRole('option', {name: 'Beitrag'}))

        await waitFor(() =>
            expect(
                screen.queryByText('Betreff und Inhalt sind erforderlich.'),
            ).not.toBeInTheDocument(),
        )
    })
})
