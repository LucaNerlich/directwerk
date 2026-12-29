import {act, render, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

const {navigation, replace, getValidAccessToken, getAccessToken} = vi.hoisted(() => ({
    navigation: {pathname: '/'},
    replace: vi.fn(),
    getValidAccessToken: vi.fn(),
    getAccessToken: vi.fn(() => null as string | null),
}))

vi.mock('next/navigation', () => ({
    usePathname: () => navigation.pathname,
    useRouter: () => ({replace}),
}))
vi.mock('@/lib/auth/session', () => ({getValidAccessToken}))
vi.mock('@/lib/auth/tokenStore', () => ({getAccessToken}))

import AuthBootstrap from './AuthBootstrap'

afterEach(() => {
    navigation.pathname = '/'
    replace.mockReset()
    getValidAccessToken.mockReset()
    getAccessToken.mockReset()
    getAccessToken.mockReturnValue(null)
})

describe('AuthBootstrap', () => {
    it('allows imprint without authentication', async () => {
        navigation.pathname = '/imprint'
        render(
            <AuthBootstrap>
                <p>Imprint page</p>
            </AuthBootstrap>,
        )

        expect(screen.getByText('Imprint page')).toBeInTheDocument()
        await act(async () => {
            await Promise.resolve()
        })
        expect(replace).not.toHaveBeenCalled()
        expect(getValidAccessToken).not.toHaveBeenCalled()
    })

    it('allows privacy without authentication', async () => {
        navigation.pathname = '/privacy'
        render(
            <AuthBootstrap>
                <p>Privacy page</p>
            </AuthBootstrap>,
        )

        expect(screen.getByText('Privacy page')).toBeInTheDocument()
        await act(async () => {
            await Promise.resolve()
        })
        expect(replace).not.toHaveBeenCalled()
        expect(getValidAccessToken).not.toHaveBeenCalled()
    })

    it('redirects protected paths when unauthenticated', async () => {
        navigation.pathname = '/tenants'
        getValidAccessToken.mockRejectedValue(new Error('AUTH_REQUIRED'))
        render(
            <AuthBootstrap>
                <p>Tenants</p>
            </AuthBootstrap>,
        )

        await act(async () => {
            await Promise.resolve()
        })
        expect(replace).toHaveBeenCalledWith('/login')
    })
})
