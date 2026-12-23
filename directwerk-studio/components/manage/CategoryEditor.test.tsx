import {fireEvent, screen, waitFor, within} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import userEvent from '@testing-library/user-event'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import CategoryEditor from '@/components/manage/CategoryEditor'
import type {Me} from '@directwerk/api/types'
import {MeProvider} from '@/lib/auth/MeProvider'

const replace = vi.fn()
vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

vi.mock('next/navigation', () => ({useRouter: () => ({replace})}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))

const createCategory = vi.fn().mockResolvedValue({
    id: 1,
    slug: 'news',
    name: 'News',
    parentId: null,
    active: true,
})
const updateCategory = vi.fn()
const deactivateCategory = vi.fn()
const listCategories = vi.fn().mockResolvedValue([])
vi.mock('@/lib/api/catalogApi', () => ({
    createCategory: (...args: unknown[]) => createCategory(...args),
    updateCategory: (...args: unknown[]) => updateCategory(...args),
    deactivateCategory: (...args: unknown[]) => deactivateCategory(...args),
    listCategories: (...args: unknown[]) => listCategories(...args),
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

describe('CategoryEditor', () => {
    beforeEach(() => {
        replace.mockClear()
        createCategory.mockClear()
    })

    it('creates a new category and redirects to its detail page', async () => {
        const user = userEvent.setup()
        renderWithLocale(
            <MeProvider me={adminMe}>
                <CategoryEditor />
            </MeProvider>,
        )

        await user.type(screen.getByLabelText('Name'), 'News')
        await user.type(screen.getByLabelText('Slug'), 'news')
        await user.click(screen.getByRole('button', {name: /Speichern/}))

        await waitFor(() =>
            expect(createCategory).toHaveBeenCalledWith({
                slug: 'news',
                name: 'News',
                parentId: undefined,
            }),
        )
        await waitFor(() => expect(replace).toHaveBeenCalledWith('/de/manage/categories/1'))
    })

    it('blocks EDITOR from creating or editing categories', async () => {
        renderWithLocale(
            <MeProvider me={editorMe}>
                <CategoryEditor />
            </MeProvider>,
        )

        expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', {name: /Speichern/})).not.toBeInTheDocument()
        await waitFor(() => expect(replace).toHaveBeenCalledWith('/de'))
        expect(createCategory).not.toHaveBeenCalled()
    })

    it('derives the slug from the name when a new category leaves it empty', async () => {
        createCategory.mockClear()
        const user = userEvent.setup()
        renderWithLocale(
            <MeProvider me={adminMe}>
                <CategoryEditor />
            </MeProvider>,
        )

        expect(screen.getByLabelText('Slug')).not.toBeRequired()
        await user.type(screen.getByLabelText('Name'), 'Interviews')
        await user.click(screen.getByRole('button', {name: /Speichern/}))

        await waitFor(() =>
            expect(createCategory).toHaveBeenCalledWith({
                slug: 'interviews',
                name: 'Interviews',
                parentId: undefined,
            }),
        )
    })

    it('waits for confirmation before deactivating and can reactivate via the active field', async () => {
        const user = userEvent.setup()
        listCategories.mockResolvedValue([
            {id: 2, slug: 'news', name: 'News', parentId: null, active: true},
        ])
        deactivateCategory.mockResolvedValue({
            id: 2,
            slug: 'news',
            name: 'News',
            parentId: null,
            active: false,
        })
        updateCategory.mockResolvedValue({
            id: 2,
            slug: 'news',
            name: 'News',
            parentId: null,
            active: true,
        })
        renderWithLocale(
            <MeProvider me={adminMe}>
                <CategoryEditor categoryId={2} />
            </MeProvider>,
        )

        await user.click(await screen.findByRole('button', {name: 'Deaktivieren'}))
        expect(deactivateCategory).not.toHaveBeenCalled()

        const dialog = await screen.findByRole('dialog')
        await user.click(
            within(dialog).getByRole('button', {name: 'Kategorie deaktivieren'}),
        )
        await waitFor(() => expect(deactivateCategory).toHaveBeenCalledWith(2))

        const active = await screen.findByRole('checkbox', {name: /Aktiv/})
        expect(active).not.toBeChecked()
        fireEvent.click(active)
        await user.click(screen.getByRole('button', {name: /Speichern/}))

        await waitFor(() =>
            expect(updateCategory).toHaveBeenCalledWith(
                2,
                expect.objectContaining({active: true, name: 'News'}),
            ),
        )
    })
})
