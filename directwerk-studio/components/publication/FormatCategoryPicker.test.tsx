import {cleanup, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import FormatCategoryPicker from '@/components/publication/FormatCategoryPicker'
import type {Me} from '@directwerk/api/types'
import {MeProvider} from '@/lib/auth/MeProvider'
import {renderWithLocale} from '@/lib/i18n/testUtils'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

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

function renderPicker(me: Me): void {
    renderWithLocale(
        <MeProvider me={me}>
            <FormatCategoryPicker
                categories={[]}
                formats={[]}
                onCategoryChange={() => undefined}
                onFormatChange={() => undefined}
                selectedCategoryIds={new Set()}
                selectedFormatIds={new Set()}
            />
        </MeProvider>,
    )
}

afterEach(cleanup)

describe('FormatCategoryPicker', () => {
    it('offers create links to TENANT_ADMIN when there are no formats or categories', () => {
        renderPicker(adminMe)

        expect(screen.getByRole('link', {name: 'Formate einrichten'})).toHaveAttribute(
            'href',
            '/de/podcast/formats/new',
        )
        expect(screen.getByRole('link', {name: 'Kategorie anlegen'})).toHaveAttribute(
            'href',
            '/de/manage/categories/new',
        )
    })

    it('hides create links from EDITOR', () => {
        renderPicker(editorMe)

        expect(screen.getByText(/Keine Formate angelegt/)).toBeInTheDocument()
        expect(screen.getByText(/Keine Kategorien angelegt/)).toBeInTheDocument()
        expect(screen.queryByRole('link', {name: 'Formate einrichten'})).not.toBeInTheDocument()
        expect(screen.queryByRole('link', {name: 'Kategorie anlegen'})).not.toBeInTheDocument()
    })
})
