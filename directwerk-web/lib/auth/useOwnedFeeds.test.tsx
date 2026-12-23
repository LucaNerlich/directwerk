import {cleanup, renderHook, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ReactNode} from 'react'

import {AUTH_REQUIRED} from '@directwerk/api/constants'

import {LocaleProvider} from '@/lib/i18n/LocaleProvider'
import {testDictionary} from '@/lib/i18n/testDictionary'

import {useOwnedFeeds} from './useOwnedFeeds'

const replace = vi.fn()
const navigation = {pathname: '/de/feeds'}

vi.mock('next/navigation', () => ({
    usePathname: () => navigation.pathname,
    useRouter: () => ({replace}),
}))

function wrapper({children}: {children: ReactNode}): React.JSX.Element {
    return (
        <LocaleProvider lang="de" dictionary={testDictionary}>
            {children}
        </LocaleProvider>
    )
}

beforeEach(() => {
    replace.mockReset()
    navigation.pathname = '/de/feeds'
})

afterEach(() => {
    cleanup()
})

describe('useOwnedFeeds', () => {
    it('redirects to the localized login with returnTo when auth is required', async () => {
        const {result} = renderHook(
            () => useOwnedFeeds(() => Promise.reject(new Error(AUTH_REQUIRED)), true),
            {wrapper},
        )

        await waitFor(() => expect(result.current.isLoading).toBe(false))

        expect(replace).toHaveBeenCalledWith('/de/login?returnTo=%2Fde%2Ffeeds')
        expect(result.current.error).toBeNull()
    })
})
