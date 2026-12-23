import {cleanup, fireEvent, render, screen} from '@testing-library/react'
import {afterEach, describe, expect, it} from 'vitest'

import DevelopersPage from '@/app/[lang]/developers/page'
import {LocaleProvider} from '@/components/i18n/LocaleProvider'
import de from '@/dictionaries/de.json'
import en from '@/dictionaries/en.json'

afterEach(cleanup)

describe('DevelopersPage', () => {
    it('shows API pitch, highlights, curl example, and docs CTA', async () => {
        const page = await DevelopersPage({params: Promise.resolve({lang: 'de'})})
        render(
            <LocaleProvider dictionary={de} lang="de">
                {page}
            </LocaleProvider>,
        )

        expect(
            screen.getByRole('heading', {name: /Die API ist das Produkt/}),
        ).toBeInTheDocument()
        expect(
            screen.getByText('/api/v1/public/site-config'),
        ).toBeInTheDocument()
        expect(screen.getByText('GET /api/v1/public/site-config')).toBeInTheDocument()
        expect(
            screen.getByRole('heading', {
                name: /Vollständige Dokumentation/,
            }),
        ).toBeInTheDocument()
        expect(
            screen.getByRole('link', {name: 'Dokumentation öffnen'}),
        ).toHaveAttribute('href', 'https://docs.directwerk.org')
        expect(
            screen.getByRole('button', {name: 'OAuth-Token-Beispiel anzeigen'}),
        ).toBeInTheDocument()
    })

    it('shows a locale-neutral OAuth snippet with English note on /en', async () => {
        const page = await DevelopersPage({params: Promise.resolve({lang: 'en'})})
        render(
            <LocaleProvider dictionary={en} lang="en">
                {page}
            </LocaleProvider>,
        )

        fireEvent.click(screen.getByRole('button', {name: 'Show OAuth token example'}))

        const code = screen.getByText(/https:\/\/api\.directwerk\.org\/oauth2\/token/)
        expect(code).toBeInTheDocument()
        expect(code.closest('pre')).not.toHaveTextContent('Hinweis')
        expect(
            screen.getByText(
                'Note: Password grant is for local/dev only. Production uses Authorization Code. See the integration guide at /docs/api/integration.',
            ),
        ).toBeInTheDocument()
        expect(screen.queryByText(/Hinweis/)).not.toBeInTheDocument()
    })
})
