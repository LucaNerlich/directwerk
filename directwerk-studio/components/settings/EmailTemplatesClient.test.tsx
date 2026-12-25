import {act, fireEvent, screen, waitFor} from '@testing-library/react'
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

async function fillAndSave(
    user: ReturnType<typeof userEvent.setup>,
    subject: string,
    body: string,
): Promise<void> {
    fireEvent.change(await screen.findByLabelText('Betreff'), {target: {value: subject}})
    fireEvent.change(screen.getByLabelText('HTML-Inhalt'), {target: {value: body}})
    await user.click(screen.getByRole('button', {name: 'Speichern'}))
}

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

        await fillAndSave(user, 'Neue Folge: {{title}}', '<p>{{title}}</p>')
        expect(await screen.findByText('Vorlage gespeichert.')).toBeInTheDocument()

        await user.selectOptions(screen.getByRole('combobox'), 'ARTICLE')
        await waitFor(() =>
            expect(getContentEmailTemplate).toHaveBeenCalledWith('ARTICLE'),
        )
        await waitFor(() =>
            expect(screen.queryByText('Vorlage gespeichert.')).not.toBeInTheDocument(),
        )
    })

    it('ignores a save that resolves after switching content type', async () => {
        const user = userEvent.setup()
        let resolveUpsert!: (value: unknown) => void
        const pendingUpsert = new Promise((resolve) => {
            resolveUpsert = resolve
        })
        upsertContentEmailTemplate.mockReturnValue(pendingUpsert)
        getContentEmailTemplate.mockImplementation((type: string) =>
            Promise.resolve(
                type === 'ARTICLE'
                    ? {
                          contentType: 'ARTICLE',
                          subjectTemplate: 'Neuer Beitrag: {{title}}',
                          bodyHtml: '<p>Artikel</p>',
                      }
                    : null,
            ),
        )
        renderWithLocale(<EmailTemplatesClient />)

        await fillAndSave(user, 'Neue Folge: {{title}}', '<p>{{title}}</p>')
        await waitFor(() =>
            expect(upsertContentEmailTemplate).toHaveBeenCalledWith('EPISODE', {
                subjectTemplate: 'Neue Folge: {{title}}',
                bodyHtml: '<p>{{title}}</p>',
            }),
        )

        await user.selectOptions(screen.getByRole('combobox'), 'ARTICLE')
        await waitFor(() =>
            expect(screen.getByLabelText('Betreff')).toHaveValue('Neuer Beitrag: {{title}}'),
        )

        await act(async () => {
            resolveUpsert({
                contentType: 'EPISODE',
                subjectTemplate: 'Neue Folge: {{title}}',
                bodyHtml: '<p>{{title}}</p>',
            })
        })

        expect(screen.getByLabelText('Betreff')).toHaveValue('Neuer Beitrag: {{title}}')
        expect(screen.getByLabelText('HTML-Inhalt')).toHaveValue('<p>Artikel</p>')
    })

    it('applies a save that resolves after switching away and back to the same type', async () => {
        const user = userEvent.setup()
        let resolveUpsert!: (value: unknown) => void
        const pendingUpsert = new Promise((resolve) => {
            resolveUpsert = resolve
        })
        upsertContentEmailTemplate.mockReturnValue(pendingUpsert)
        getContentEmailTemplate.mockImplementation((type: string) =>
            Promise.resolve(
                type === 'ARTICLE'
                    ? {
                          contentType: 'ARTICLE',
                          subjectTemplate: 'Neuer Beitrag: {{title}}',
                          bodyHtml: '<p>Artikel</p>',
                      }
                    : {
                          contentType: 'EPISODE',
                          subjectTemplate: 'Alte Folge: {{title}}',
                          bodyHtml: '<p>Alt</p>',
                      },
            ),
        )
        renderWithLocale(<EmailTemplatesClient />)

        await fillAndSave(user, 'Neue Folge: {{title}}', '<p>Neu</p>')
        await waitFor(() =>
            expect(upsertContentEmailTemplate).toHaveBeenCalledWith('EPISODE', {
                subjectTemplate: 'Neue Folge: {{title}}',
                bodyHtml: '<p>Neu</p>',
            }),
        )

        await user.selectOptions(screen.getByRole('combobox'), 'ARTICLE')
        await waitFor(() =>
            expect(screen.getByLabelText('Betreff')).toHaveValue('Neuer Beitrag: {{title}}'),
        )

        await user.selectOptions(screen.getByRole('combobox'), 'EPISODE')
        await waitFor(() =>
            expect(screen.getByLabelText('Betreff')).toHaveValue('Alte Folge: {{title}}'),
        )

        await act(async () => {
            resolveUpsert({
                contentType: 'EPISODE',
                subjectTemplate: 'Neue Folge: {{title}}',
                bodyHtml: '<p>Neu</p>',
            })
        })

        expect(screen.getByLabelText('Betreff')).toHaveValue('Neue Folge: {{title}}')
        expect(screen.getByLabelText('HTML-Inhalt')).toHaveValue('<p>Neu</p>')
    })

    it('clears a validation error when switching content type', async () => {
        const user = userEvent.setup()
        renderWithLocale(<EmailTemplatesClient />)

        await fillAndSave(user, '   ', '   ')
        expect(
            await screen.findByText('Betreff und Inhalt sind erforderlich.'),
        ).toBeInTheDocument()

        await user.selectOptions(screen.getByRole('combobox'), 'ARTICLE')
        await waitFor(() =>
            expect(
                screen.queryByText('Betreff und Inhalt sind erforderlich.'),
            ).not.toBeInTheDocument(),
        )
    })
})
