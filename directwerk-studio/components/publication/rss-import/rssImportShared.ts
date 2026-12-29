'use client'

import {useEffect, useLayoutEffect, useRef, useState} from 'react'

import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'

import type {RssImportBulkResultView} from './types'

export function useRssImportPrerequisites(
    load: () => Promise<void>,
    fallbackError: string,
): {
    status: 'loading' | 'ready' | 'error'
    error: string | null
    reload: () => void
} {
    const authRedirect = useAuthRequired()
    const authRedirectRef = useRef(authRedirect)
    // Issue #417: writing a ref during render violates the Rules of React.
    useLayoutEffect(() => {
        authRedirectRef.current = authRedirect
    }, [authRedirect])
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
    const [error, setError] = useState<string | null>(null)
    const [reloadToken, setReloadToken] = useState(0)

    useEffect(() => {
        let active = true
        setStatus('loading')
        setError(null)
        void load()
            .then(() => {
                if (active) {
                    setStatus('ready')
                }
            })
            .catch((reason: unknown) => {
                if (!active || authRedirectRef.current(reason)) {
                    return
                }
                setStatus('error')
                setError(reason instanceof Error ? reason.message : fallbackError)
            })
        return () => {
            active = false
        }
    }, [reloadToken])

    return {
        status,
        error,
        reload: () => setReloadToken((value) => value + 1),
    }
}

export function formatRssManualDoneDescription(
    noun: string,
    imported: number,
    alreadyImported: number,
    skipped: number,
): string {
    return `${imported} ${noun} importiert, ${alreadyImported} bereits vorhanden, ${skipped} übersprungen. Entwürfe kannst du jetzt prüfen und veröffentlichen.`
}

export function formatRssBulkDoneDescription(
    noun: string,
    result: RssImportBulkResultView,
): string {
    return `${result.queuedCount} ${noun} sind in der Warteschlange (${result.alreadyImported} bereits vorhanden). Du erhältst eine E-Mail an ${result.notifyEmail}, sobald der Import fertig ist. Entwürfe kannst du danach prüfen und veröffentlichen.`
}
