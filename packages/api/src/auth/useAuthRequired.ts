'use client'

import {useCallback, useRef} from 'react'
import {useRouter} from 'next/navigation'

import {AUTH_REQUIRED} from '../constants'

/** Redirects to `redirectTo` (default `/login`) when `error` is `AUTH_REQUIRED`. */
export function useAuthRequired(redirectTo = '/login'): (error: unknown) => boolean {
    const router = useRouter()
    // Keep the returned handler stable across renders even if a router object is recreated.
    const routerRef = useRef(router)
    routerRef.current = router

    return useCallback(
        (error: unknown) => {
            if (error instanceof Error && error.message === AUTH_REQUIRED) {
                routerRef.current.replace(redirectTo)
                return true
            }
            return false
        },
        [redirectTo],
    )
}
