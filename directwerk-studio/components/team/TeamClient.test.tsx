import {act, fireEvent, screen, waitFor, within} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {afterEach, describe, expect, it, vi} from 'vitest'

import TeamClient from '@/components/team/TeamClient'
import {deactivateTenantUser, listTenantUsers, listUserRestrictions, replaceUserRestrictions} from '@/lib/api/tenantSettingsApi'
import {MeProvider} from '@/lib/auth/MeProvider'
import type {TenantUser} from '@directwerk/api/types'

// The load effect depends on the router object: it must be stable across
// renders or the effect re-runs forever and loading never finishes.
const mockRouter = {replace: vi.fn()}
vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

vi.mock('next/navigation', () => ({useRouter: () => mockRouter}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/api/tenantSettingsApi', () => ({
    listTenantUsers: vi.fn().mockResolvedValue({content: [], totalElements: 0, page: 0, size: 50}),
    inviteTenantUser: vi.fn(),
    deactivateTenantUser: vi.fn(),
    reactivateTenantUser: vi.fn(),
    listUserRestrictions: vi.fn().mockResolvedValue([]),
    replaceUserRestrictions: vi.fn(),
}))

const listAllTenantEditorsMock = vi.fn().mockResolvedValue([])
vi.mock('@/lib/api/listAllTenantEditors', () => ({
    listAllTenantEditors: (...args: unknown[]) => listAllTenantEditorsMock(...args),
}))

const admin: TenantUser = {
    userId: 1,
    email: 'admin@example.com',
    name: 'Admin',
    roles: ['TENANT_ADMIN'],
    status: 'ACTIVE',
    invitedAt: null,
    lastLoginAt: null,
}

const editor: TenantUser = {
    userId: 5,
    email: 'editor@example.com',
    name: 'Editor',
    roles: ['EDITOR'],
    status: 'ACTIVE',
    invitedAt: null,
    lastLoginAt: null,
}

function pageOf(...content: TenantUser[]) {
    return {content, totalElements: content.length, page: 0, size: 50}
}

function renderTeam() {
    renderWithLocale(
        <MeProvider
            me={{userId: 1, email: 'admin@example.com', name: 'Admin', roles: ['TENANT_ADMIN'], tenantId: 1}}
        >
            <TeamClient />
        </MeProvider>,
    )
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('TeamClient RBAC', () => {
    it('shows the rights section with a member picker for editors', async () => {
        vi.mocked(listTenantUsers).mockResolvedValue(pageOf(admin, editor))
        listAllTenantEditorsMock.mockResolvedValue([editor])
        renderTeam()

        expect(await screen.findByText('Zugriffsrechte')).toBeInTheDocument()
        expect(screen.getByText(/Redakteure haben standardmäßig/)).toBeInTheDocument()
        const dialog = screen.getByLabelText('Mitglied')
        expect(dialog).toHaveValue('5')
        expect(await screen.findByLabelText('Folgen: Löschen')).toBeInTheDocument()
        expect(listTenantUsers).toHaveBeenCalledWith(
            expect.objectContaining({page: 0, size: 50}),
        )
        expect(listAllTenantEditorsMock).toHaveBeenCalledTimes(1)
    })

    it('saves restriction changes for the selected member', async () => {
        vi.mocked(listTenantUsers).mockResolvedValue(pageOf(admin, editor))
        listAllTenantEditorsMock.mockResolvedValue([editor])
        vi.mocked(replaceUserRestrictions).mockResolvedValue([
            {entityType: 'EPISODE', operation: 'DELETE', scope: 'DENY'},
        ])
        renderTeam()

        const select = await screen.findByLabelText('Folgen: Löschen')
        fireEvent.change(select, {target: {value: 'DENIED'}})
        fireEvent.click(screen.getByRole('button', {name: 'Rechte speichern'}))

        await waitFor(() =>
            expect(replaceUserRestrictions).toHaveBeenCalledWith(5, [
                {entityType: 'EPISODE', operation: 'DELETE', scope: 'DENY'},
            ]),
        )
        expect(await screen.findByText('Zugriffsrechte gespeichert.')).toBeInTheDocument()
    })

    it('hides the rights editor when no editors exist', async () => {
        vi.mocked(listTenantUsers).mockResolvedValue(pageOf(admin))
        listAllTenantEditorsMock.mockResolvedValue([])
        renderTeam()

        expect(await screen.findByText('Zugriffsrechte')).toBeInTheDocument()
        expect(
            await screen.findByText(/Keine aktiven Redakteure vorhanden/),
        ).toBeInTheDocument()
        expect(within(document.body).queryByLabelText('Folgen: Löschen')).not.toBeInTheDocument()
    })

    it('does not show rights empty-state while editors are still loading', async () => {
        let resolveEditors!: (users: TenantUser[]) => void
        listAllTenantEditorsMock.mockReturnValue(
            new Promise<TenantUser[]>((resolve) => {
                resolveEditors = resolve
            }),
        )
        vi.mocked(listTenantUsers).mockResolvedValue(pageOf(admin))
        renderTeam()

        expect(await screen.findByText('Zugriffsrechte')).toBeInTheDocument()
        expect(screen.queryByText(/Keine aktiven Redakteure vorhanden/)).not.toBeInTheDocument()

        resolveEditors([])
        expect(
            await screen.findByText(/Keine aktiven Redakteure vorhanden/),
        ).toBeInTheDocument()
    })

    it('sends server-side search to the directory endpoint without re-walking editors', async () => {
        vi.mocked(listTenantUsers).mockResolvedValue(pageOf(admin, editor))
        listAllTenantEditorsMock.mockResolvedValue([editor])
        vi.mocked(listUserRestrictions).mockResolvedValue([
            {entityType: 'ARTICLE', operation: 'PUBLISH', scope: 'DENY'},
        ])
        renderTeam()
        await screen.findByText('Zugriffsrechte')
        expect(listAllTenantEditorsMock).toHaveBeenCalledTimes(1)

        const publishRight = await screen.findByLabelText('Beiträge: Veröffentlichen')
        fireEvent.change(publishRight, {target: {value: 'OWN_ONLY'}})
        const restrictionCalls = vi.mocked(listUserRestrictions).mock.calls.length

        fireEvent.change(screen.getByLabelText('Suchen'), {target: {value: 'editor'}})

        await waitFor(() =>
            expect(listTenantUsers).toHaveBeenCalledWith(
                expect.objectContaining({page: 0, size: 50, q: 'editor'}),
            ),
        )
        expect(listAllTenantEditorsMock).toHaveBeenCalledTimes(1)
        // A search keystroke must not remount the editor and drop the unsaved right (#1064).
        expect(vi.mocked(listUserRestrictions).mock.calls.length).toBe(restrictionCalls)
        expect(screen.getByLabelText('Beiträge: Veröffentlichen')).toHaveValue('OWN_ONLY')
    })

    it('keeps the editor and search focus while a search reload is pending', async () => {
        vi.mocked(listTenantUsers).mockResolvedValue(pageOf(admin, editor))
        listAllTenantEditorsMock.mockResolvedValue([editor])
        vi.mocked(listUserRestrictions).mockResolvedValue([
            {entityType: 'ARTICLE', operation: 'PUBLISH', scope: 'DENY'},
        ])
        renderTeam()

        const publishRight = await screen.findByLabelText('Beiträge: Veröffentlichen')
        fireEvent.change(publishRight, {target: {value: 'OWN_ONLY'}})

        let resolveSearch!: (value: ReturnType<typeof pageOf>) => void
        vi.mocked(listTenantUsers).mockReturnValue(
            new Promise((resolve) => {
                resolveSearch = resolve
            }),
        )
        const search = screen.getByLabelText('Suchen')
        search.focus()
        fireEvent.change(search, {target: {value: 'editor'}})

        await waitFor(() =>
            expect(listTenantUsers).toHaveBeenCalledWith(
                expect.objectContaining({page: 0, size: 50, q: 'editor'}),
            ),
        )
        await act(async () => {})
        expect(screen.queryByText('Wird geladen…')).not.toBeInTheDocument()
        expect(search).toHaveFocus()
        expect(screen.getByLabelText('Beiträge: Veröffentlichen')).toHaveValue('OWN_ONLY')

        resolveSearch(pageOf(admin))
        await waitFor(() =>
            expect(screen.queryByRole('button', {name: 'Deaktivieren'})).not.toBeInTheDocument(),
        )
        expect(screen.getByLabelText('Beiträge: Veröffentlichen')).toHaveValue('OWN_ONLY')
    })

    it('keeps unsaved editor and invite state when a background search reload fails', async () => {
        vi.mocked(listTenantUsers).mockResolvedValue(pageOf(admin, editor))
        listAllTenantEditorsMock.mockResolvedValue([editor])
        vi.mocked(listUserRestrictions).mockResolvedValue([
            {entityType: 'ARTICLE', operation: 'PUBLISH', scope: 'DENY'},
        ])
        renderTeam()

        const publishRight = await screen.findByLabelText('Beiträge: Veröffentlichen')
        fireEvent.change(publishRight, {target: {value: 'OWN_ONLY'}})
        fireEvent.change(screen.getByLabelText('E-Mail'), {target: {value: 'new@example.com'}})

        vi.mocked(listTenantUsers).mockRejectedValue(new Error('Netzwerkfehler'))
        fireEvent.change(screen.getByLabelText('Suchen'), {target: {value: 'editor'}})

        expect(await screen.findByText('Netzwerkfehler')).toBeInTheDocument()
        expect(screen.getByLabelText('Beiträge: Veröffentlichen')).toHaveValue('OWN_ONLY')
        expect(screen.getByLabelText('E-Mail')).toHaveValue('new@example.com')
        expect(screen.getByLabelText('Suchen')).toBeInTheDocument()
    })

    it('requires a second click before deactivating a team member', async () => {
        vi.mocked(listTenantUsers).mockResolvedValue(pageOf(admin, editor))
        listAllTenantEditorsMock.mockResolvedValue([editor])
        vi.mocked(deactivateTenantUser).mockResolvedValue({...editor, status: 'DISABLED'})
        renderTeam()

        fireEvent.click(await screen.findByRole('button', {name: 'Deaktivieren'}))
        expect(deactivateTenantUser).not.toHaveBeenCalled()

        fireEvent.click(
            await screen.findByRole('button', {name: 'Wirklich deaktivieren'}),
        )
        await waitFor(() => expect(deactivateTenantUser).toHaveBeenCalledWith(5))
    })
})
