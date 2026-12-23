'use client'

import {useCallback} from 'react'
import {useRouter} from 'next/navigation'

import {AUTH_REQUIRED} from '../constants'

/** Redirects to `redirectTo` (default `/login`) when `error` is `AUTH_REQUIRED`. */
export function useAuthRequired(redirectTo = '/login'): (error: unknown) => boolean {
    const router = useRouter()

    return useCallback(
        (error: unknown) => {
            if (error instanceof Error && error.message === AUTH_REQUIRED) {
                router.replace(redirectTo)
                return true
            }
            return false
        },
        [router, redirectTo],
    )
}
