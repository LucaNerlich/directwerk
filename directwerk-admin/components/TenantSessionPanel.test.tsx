import {cleanup, render, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {afterEach, describe, expect, it, vi} from 'vitest'

import TenantSessionPanel from '@/components/TenantSessionPanel'
import {tenantTokenStore} from '@/lib/auth/tenantTokenStore'
import {refreshTenantAccessToken} from '@/lib/auth/tenantSession'

const loginTenantSession = vi.fn()

vi.mock('@/lib/auth/tenantSession', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/auth/tenantSession')>()
    return {
        ...actual,
        loginTenantSession: (...args: unknown[]) => loginTenantSession(...args),
    }
})

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    vi.restoreAllMocks()
    tenantTokenStore.clearTokens()
})

describe('TenantSessionPanel', () => {
    it('hydrates without a stored session and signs in', async () => {
        const user = userEvent.setup()
        const onSessionChange = vi.fn()
        loginTenantSession.mockResolvedValue(undefined)

        render(<TenantSessionPanel onSessionChange={onSessionChange} />)

        expect(screen.getByText('No tenant session.')).toBeInTheDocument()

        await user.type(
            screen.getByLabelText('Tenant host'),
            'alpha-a.localhost'
        )
        await user.type(screen.getByLabelText('Email'), 'admin@alpha.test')
        await user.type(screen.getByLabelText('Password'), 'secret')
        await user.click(screen.getByRole('button', {name: 'Sign in to tenant'}))

        await waitFor(() =>
            expect(loginTenantSession).toHaveBeenCalledWith({
                email: 'admin@alpha.test',
                password: 'secret',
                tenantHost: 'alpha-a.localhost',
            })
        )
        expect(
            screen.getByText('Connected as tenant admin on alpha-a.localhost.')
        ).toBeInTheDocument()
        expect(onSessionChange).toHaveBeenCalledTimes(1)
    })

    it('rejects an invalid tenant host without calling the session API', async () => {
        const user = userEvent.setup()
        render(<TenantSessionPanel />)

        await user.type(screen.getByLabelText('Tenant host'), 'not a host!!')
        await user.type(screen.getByLabelText('Email'), 'admin@alpha.test')
        await user.type(screen.getByLabelText('Password'), 'secret')
        await user.click(screen.getByRole('button', {name: 'Sign in to tenant'}))

        expect(
            screen.getByText('Enter a valid tenant host (e.g. alpha-a.localhost).')
        ).toBeInTheDocument()
        expect(loginTenantSession).not.toHaveBeenCalled()
    })

    it('reflects a session cleared elsewhere via the token store', async () => {
        tenantTokenStore.setTokens(
            {access_token: 'tenant-access', expires_in: 900},
            'alpha-a.localhost'
        )

        render(<TenantSessionPanel />)

        expect(await screen.findByText('alpha-a.localhost')).toBeInTheDocument()

        // Simulate another panel (e.g. products) clearing expired credentials.
        tenantTokenStore.clearTokens()

        await waitFor(() =>
            expect(screen.getByText('No tenant session.')).toBeInTheDocument()
        )
    })

    it('aborts an in-flight tenant refresh before clearing the session', async () => {
        const user = userEvent.setup()
        let resolveRefresh!: (response: Response) => void
        const refreshGate = new Promise<Response>((resolve) => {
            resolveRefresh = resolve
        })
        let resolveLogout!: (response: Response) => void
        const logoutGate = new Promise<Response>((resolve) => {
            resolveLogout = resolve
        })
        let refreshSignal: AbortSignal | undefined
        let refreshAbortedAtLogout: boolean | undefined
        vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
            if (String(input).includes('tenant-refresh')) {
                refreshSignal = init?.signal ?? undefined
                return refreshGate
            }
            refreshAbortedAtLogout = refreshSignal?.aborted ?? false
            return logoutGate
        })
        tenantTokenStore.setTokens(
            {access_token: 'old-token', expires_in: 0},
            'alpha-a.localhost'
        )

        render(<TenantSessionPanel />)
        const pendingRefresh = refreshTenantAccessToken()
        await user.click(screen.getByRole('button', {name: 'Clear session'}))

        await waitFor(() => expect(refreshAbortedAtLogout).toBeDefined())
        expect(refreshAbortedAtLogout).toBe(true)
        expect(tenantTokenStore.getAccessToken()).toBe('old-token')

        // A refresh response landing after the logout POST was sent must not restore tokens.
        resolveRefresh(
            new Response(JSON.stringify({access_token: 'stale-token', expires_in: 900}), {
                status: 200,
            })
        )
        await expect(pendingRefresh).rejects.toThrow()
        expect(tenantTokenStore.getAccessToken()).toBe('old-token')

        resolveLogout(new Response(null, {status: 204}))
        await waitFor(() =>
            expect(screen.getByText('Tenant session cleared.')).toBeInTheDocument()
        )
        expect(tenantTokenStore.getAccessToken()).toBeNull()
        expect(tenantTokenStore.getTenantHost()).toBeNull()
    })
})
