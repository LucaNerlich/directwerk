import {screen} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {describe, expect, it, vi} from 'vitest'

import SlugField from '@/components/publication/SlugField'

const taken = new Set(['vergeben'])

function renderSlug(value: string) {
    return renderWithLocale(
        <SlugField
            checkTaken={(slug) => taken.has(slug)}
            onChange={vi.fn()}
            value={value}
        />,
    )
}

describe('SlugField', () => {
    it('shows taken status immediately without waiting for a debounce', () => {
        const {rerender} = renderSlug('frei')

        expect(screen.getByText('Slug verfügbar.')).toBeInTheDocument()

        rerender(
            <SlugField
                checkTaken={(slug) => taken.has(slug)}
                onChange={vi.fn()}
                value="vergeben"
            />,
        )

        expect(screen.getByRole('alert')).toHaveTextContent('Dieser Slug ist bereits vergeben.')
        expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true')
    })

    it('shows malformed status immediately', () => {
        renderSlug('Ungültig!')

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Nur Buchstaben, Zahlen und Bindestriche (max. 64 Zeichen).',
        )
        expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true')
    })
})
