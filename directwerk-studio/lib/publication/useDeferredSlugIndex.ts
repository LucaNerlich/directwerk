'use client'

import {useEffect, useState, type Dispatch, type SetStateAction} from 'react'

import {toSlugEntries, type SlugEntry} from './slugAvailability'

/**
 * Loads the `{id, slug}` index after first paint so TipTap / media chrome are
 * not contended by the full list download. Slug uniqueness only needs id+slug.
 */
export function useDeferredSlugIndex(
    load: () => Promise<ReadonlyArray<{id: number; slug: string}>>,
    authRedirect: (error: unknown) => boolean,
): [SlugEntry[], Dispatch<SetStateAction<SlugEntry[]>>] {
    const [slugIndex, setSlugIndex] = useState<SlugEntry[]>([])

    useEffect(() => {
        let active = true
        let idleHandle: number | undefined
        let timeoutHandle: ReturnType<typeof setTimeout> | undefined

        const loadSlugIndex = (): void => {
            void load()
                .then((loaded) => {
                    if (active) {
                        setSlugIndex(toSlugEntries(loaded))
                    }
                })
                .catch((error: unknown) => {
                    if (active) {
                        authRedirect(error)
                    }
                })
        }

        if (typeof requestIdleCallback === 'function') {
            idleHandle = requestIdleCallback(() => loadSlugIndex(), {timeout: 1500})
        } else {
            timeoutHandle = setTimeout(loadSlugIndex, 0)
        }

        return () => {
            active = false
            if (idleHandle !== undefined && typeof cancelIdleCallback === 'function') {
                cancelIdleCallback(idleHandle)
            }
            if (timeoutHandle !== undefined) {
                clearTimeout(timeoutHandle)
            }
        }
    }, [authRedirect, load])

    return [slugIndex, setSlugIndex]
}
