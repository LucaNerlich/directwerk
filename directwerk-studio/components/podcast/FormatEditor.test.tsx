import {cleanup, fireEvent, screen, waitFor} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import userEvent from '@testing-library/user-event'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import FormatEditor from '@/components/podcast/FormatEditor'
import {MeProvider} from '@/lib/auth/MeProvider'
import type {Me} from '@directwerk/api/types'
import {uploadMediaFile} from '@/lib/media/upload'
import {clearCachedTenantData} from '@directwerk/api/client/useCachedTenantQuery'

const replace = vi.fn()
vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

vi.mock('next/navigation', () => ({
    usePathname: () => '/podcast/formats/new',
    useRouter: () => ({replace}),
}))
vi.mock('@directwerk/api/auth/useAuthRequired', () => ({
    useAuthRequired: () => () => false,
}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))

const createFormat = vi.fn().mockResolvedValue({
    id: 1,
    slug: 'interview',
    name: 'Interview',
    active: true,
    description: null,
    requiredLevelSortOrder: null,
    sortOrder: 0,
})
const updateFormat = vi.fn()
const listFormats = vi.fn().mockResolvedValue([])
vi.mock('@/lib/api/catalogApi', () => ({
    createFormat: (...args: unknown[]) => createFormat(...args),
    updateFormat: (...args: unknown[]) => updateFormat(...args),
    deactivateFormat: vi.fn(),
    listFormats: (...args: unknown[]) => listFormats(...args),
}))
vi.mock('@/lib/api/mediaApi', () => ({
    getMediaUploadLimits: vi.fn().mockResolvedValue(null),
    getMediaPreviewUrl: vi.fn(),
    listMedia: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/lib/api/subscriptionApi', () => ({
    listPublicLevels: vi.fn().mockResolvedValue([
        {id: 1, slug: 'fan', title: 'Fan', sortOrder: 10},
        {id: 2, slug: 'supporter', title: 'Supporter', sortOrder: 20},
    ]),
}))
vi.mock('@/lib/media/upload', () => ({
    uploadMediaFile: vi.fn(),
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

function renderEditor(me: Me = adminMe, formatId?: number): void {
    renderWithLocale(
        <MeProvider me={me}>
            <FormatEditor formatId={formatId} />
        </MeProvider>,
    )
}

describe('FormatEditor', () => {
    beforeEach(() => {
        clearCachedTenantData('public-levels', 'tenant.test')
        createFormat.mockClear()
        replace.mockClear()
    })

    afterEach(() => {
        cleanup()
    })

    it('renders Mindest-Stufe and Sortierung labels with helper texts', () => {
        renderEditor()

        expect(screen.getByLabelText('Mindest-Stufe')).toBeInTheDocument()
        expect(
            screen.getByLabelText('Anzeigereihenfolge in der Formatauswahl'),
        ).toBeInTheDocument()
        expect(
            screen.getByText(/Niedrigste Stufe, die auf Folgen dieses Formats zugreifen darf/),
        ).toBeInTheDocument()
        expect(
            screen.getByText(/erscheint — hat nichts mit Zugriff zu tun/),
        ).toBeInTheDocument()
    })

    it('offers the level catalog in the Mindest-Stufe dropdown', async () => {
        renderEditor()

        expect(
            await screen.findByRole('option', {name: 'Öffentlich / Keine Mindeststufe'}),
        ).toBeInTheDocument()
        await waitFor(() => {
            expect(screen.getByRole('option', {name: 'Fan (10)'})).toBeInTheDocument()
            expect(screen.getByRole('option', {name: 'Supporter (20)'})).toBeInTheDocument()
        })
    })

    it('creates a new format and redirects to its detail page', async () => {
        const user = userEvent.setup()
        renderEditor()

        await user.type(screen.getByLabelText('Name'), 'Interview')
        await user.type(screen.getByLabelText('Slug'), 'interview')
        await user.click(screen.getByRole('button', {name: /Speichern/}))

        await waitFor(() => expect(createFormat).toHaveBeenCalledWith({
            slug: 'interview',
            name: 'Interview',
            description: '',
            // #530: 0 clears/creates a floor of "every active level"; omitting the field
            // left a stale floor in place on update.
            requiredLevelSortOrder: 0,
            sortOrder: undefined,
        }))
        await waitFor(() => expect(replace).toHaveBeenCalledWith('/de/podcast/formats/1'))
    })

    it('sends sortOrder 0 when clearing the sort order on an existing format', async () => {
        const user = userEvent.setup()
        const existing = {
            id: 5,
            slug: 'interview',
            name: 'Interview',
            active: true,
            description: null,
            requiredLevelSortOrder: null,
            sortOrder: 5,
            coverAssetId: null,
        }
        listFormats.mockResolvedValueOnce([existing])
        updateFormat.mockResolvedValueOnce({...existing, sortOrder: 0})
        renderEditor(adminMe, 5)

        const input = await screen.findByLabelText('Anzeigereihenfolge in der Formatauswahl')
        expect(input).toHaveValue(5)
        await user.clear(input)
        await user.click(screen.getByRole('button', {name: /Speichern/}))

        await waitFor(() =>
            expect(updateFormat).toHaveBeenCalledWith(5, {
                name: 'Interview',
                description: '',
                requiredLevelSortOrder: 0,
                sortOrder: 0,
                coverAssetId: undefined,
            }),
        )
        await waitFor(() => expect(input).toHaveValue(0))
    })

    it('surfaces a cover upload failure instead of swallowing it', async () => {
        vi.mocked(uploadMediaFile).mockRejectedValueOnce(
            new Error('Cover-Upload fehlgeschlagen.'),
        )
        renderEditor()

        const fileInput = screen.getByLabelText('Titelbild hochladen')
        const file = new File(['cover'], 'cover.png', {type: 'image/png'})
        fireEvent.change(fileInput, {target: {files: [file]}})

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent(
                'Cover-Upload fehlgeschlagen.',
            ),
        )
    })

    it('blocks EDITOR from creating or editing formats', async () => {
        renderEditor(editorMe)

        expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
        expect(
            screen.queryByRole('button', {name: /Speichern/}),
        ).not.toBeInTheDocument()
        await waitFor(() => expect(replace).toHaveBeenCalledWith('/de'))
        expect(createFormat).not.toHaveBeenCalled()
    })
})
