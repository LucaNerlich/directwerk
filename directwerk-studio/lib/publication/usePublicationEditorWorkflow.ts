'use client'

import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react'

import {useDraftAutosave} from '@/lib/editor/useDraftAutosave'
import type {PublicationStatus} from '@directwerk/api/types'

export interface PublicationEditorWorkflowState<T extends {status: PublicationStatus}> {
    isSaving: boolean
    errorMessage: string | null
    setErrorMessage: React.Dispatch<React.SetStateAction<string | null>>
    saveHint: string | null
    isDirty: boolean
    markDirty: () => void
    save: (options?: {
        autosave?: boolean
        deferCreateRedirect?: boolean
    }) => Promise<T | null>
    runWorkflow: (
        action: (current: T) => Promise<T>,
        options?: {persistTags?: boolean},
    ) => Promise<void>
}

export function usePublicationEditorWorkflow<T extends {
    id: number
    status: PublicationStatus
}>({
    publicationId,
    publication,
    loadError = false,
    persistTags,
    saveImpl,
    onWorkflowComplete,
    autosaveBlocked = false,
    authRedirect,
    replaceLocation,
}: {
    publicationId?: number
    publication: T | null
    loadError?: boolean
    persistTags?: (current: T) => Promise<T>
    saveImpl: (options?: {
        autosave?: boolean
        deferCreateRedirect?: boolean
        navigate?: (href: string) => void
    }) => Promise<T | null>
    onWorkflowComplete?: (next: T) => void
    autosaveBlocked?: boolean
    authRedirect: (error: unknown) => boolean
    replaceLocation?: (href: string) => void
}): PublicationEditorWorkflowState<T> {
    const [isSaving, setIsSaving] = useState(false)
    const [isAutosaving, setIsAutosaving] = useState(false)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [saveHint, setSaveHint] = useState<string | null>(null)
    const [isDirty, setIsDirty] = useState(false)
    const [dirtyRevision, setDirtyRevision] = useState(0)
    const replaceLocationRef = useRef(replaceLocation)
    const publicationRef = useRef(publication)
    // Refs are written in a layout effect, not during render: a discarded concurrent render must
    // not publish its props, and React Compiler can then optimise the editor (#1087).
    useLayoutEffect(() => {
        replaceLocationRef.current = replaceLocation
        publicationRef.current = publication
    }, [publication, replaceLocation])

    // DRAFT writes live columns; PUBLISHED stages a working-draft overlay. Pure so the render
    // output never reads the layout-effect ref (#1087 review).
    const isEditableStatus = (status: string | null | undefined): boolean =>
        status === null || status === undefined || status === 'DRAFT' || status === 'PUBLISHED'

    const isEditablePublication = useCallback((): boolean => {
        return isEditableStatus(publicationRef.current?.status)
    }, [])

    const canAutosave = useCallback((): boolean => {
        return publicationId !== undefined && isEditablePublication()
    }, [publicationId, isEditablePublication])

    const dirtyRevisionRef = useRef(0)
    const historyGuardRef = useRef<{
        generation: number
        sentinelHref: string | null
        leaving: boolean
        ignorePopState: boolean
    }>({generation: 0, sentinelHref: null, leaving: false, ignorePopState: false})
    // One in-flight write at a time, regardless of who started it.
    const writeInFlightRef = useRef<Promise<T | null> | null>(null)
    const writeAuthFailedRef = useRef(false)

    const markDirty = useCallback(() => {
        if (!isEditablePublication()) {
            return
        }
        setIsDirty(true)
        // #557: mirror the counter so a save can compare it after the round trip — React state
        // read inside the callback would be the value captured when the request started.
        dirtyRevisionRef.current += 1
        setDirtyRevision((current) => current + 1)
        setSaveHint('Ungespeicherte Änderungen')
    }, [isEditablePublication])

    const replaceLocationNow = useCallback((href: string): void => {
        if (replaceLocationRef.current !== undefined) {
            replaceLocationRef.current(href)
            return
        }
        window.location.replace(href)
    }, [])

    const navigateReplacingGuard = useCallback((href: string): void => {
        const guardState = historyGuardRef.current
        if (
            guardState.sentinelHref !== null &&
            !guardState.leaving &&
            window.location.href === guardState.sentinelHref
        ) {
            guardState.leaving = true
            guardState.sentinelHref = null
            guardState.ignorePopState = true
            window.addEventListener(
                'popstate',
                () => replaceLocationNow(href),
                {once: true},
            )
            window.history.back()
            return
        }
        replaceLocationNow(href)
    }, [replaceLocationNow])

    const save = useCallback(
        async (options?: {
            autosave?: boolean
            fromWorkflow?: boolean
            deferCreateRedirect?: boolean
        }): Promise<T | null> => {
            if (loadError) {
                return null
            }

            if (!isEditablePublication()) {
                if (options?.autosave === true) {
                    setIsDirty(false)
                }
                return publicationRef.current
            }

            const userInitiated = !options?.fromWorkflow && options?.autosave !== true
            // Set the busy flag BEFORE waiting: otherwise the Save button looks idle during the
            // wait and every extra click queues another write that resumes together (#1388).
            if (userInitiated) {
                setIsSaving(true)
            }
            if (options?.autosave === true) {
                setIsAutosaving(true)
            }
            // Capture the baseline before waiting: the queued request was built from the
            // invocation-time closure, so edits committed during the wait are not in the body
            // and must keep the dirty flag (#1388 review).
            const revisionAtStart = dirtyRevisionRef.current
            let inflight = writeInFlightRef.current
            while (inflight !== null) {
                // No write may overlap one that is still in flight: the older body can land last
                // and overwrite newer text, whether the overlap comes from two manual saves, a
                // workflow action, or the autosave (#1388 review).
                await inflight.catch(() => null)
                if (writeInFlightRef.current === inflight) {
                    // The owner may not have run its finally yet; release so the next waiter
                    // does not all resume against the same settled promise.
                    writeInFlightRef.current = null
                }
                if (writeAuthFailedRef.current) {
                    // The write we waited for already hit an auth failure; do not send a second
                    // doomed request (#1388).
                    if (userInitiated) {
                        setIsSaving(false)
                    }
                    if (options?.autosave === true) {
                        setIsAutosaving(false)
                    }
                    return null
                }
                // Another write queued while we waited: drain it before starting ours.
                inflight = writeInFlightRef.current
            }
            // The waiter may have outlived the previous request's busy cleanup.
            if (userInitiated) {
                setIsSaving(true)
            }
            if (options?.autosave === true) {
                setIsAutosaving(true)
            }
            setErrorMessage(null)

            let pending: Promise<T | null> | null = null
            try {
                pending = saveImpl({...(options ?? {}), navigate: navigateReplacingGuard})
                if (pending === null) {
                    return publicationRef.current
                }
                writeInFlightRef.current = pending
                writeAuthFailedRef.current = false
                const result = await pending
                if (result !== null) {
                    // #557: only clear the dirty flag when nothing was typed while the request was
                    // in flight — otherwise the editor reported "Automatisch gespeichert" while the
                    // last edit was never sent, and the autosave effect could not re-arm because
                    // isDirty had been reset.
                    if (dirtyRevisionRef.current === revisionAtStart) {
                        setIsDirty(false)
                        setSaveHint(
                            options?.autosave === true
                                ? 'Automatisch gespeichert'
                                : 'Gespeichert',
                        )
                    }
                }
                return result
            } catch (error) {
                if (authRedirect(error)) {
                    writeAuthFailedRef.current = true
                    return null
                }
                setErrorMessage(
                    error instanceof Error ? error.message : 'Aktion fehlgeschlagen.',
                )
                return null
            } finally {
                if (userInitiated) {
                    setIsSaving(false)
                }
                if (options?.autosave === true) {
                    setIsAutosaving(false)
                }
                if (writeInFlightRef.current === pending) {
                    writeInFlightRef.current = null
                }
            }
        },
        [authRedirect, isEditablePublication, loadError, navigateReplacingGuard, saveImpl],
    )

    // New items cannot autosave (no id yet), and no editor registered an unload guard, so a
    // reload or tab close silently discarded the whole draft (#1056).
    useEffect(() => {
        if (!isDirty) {
            return
        }
        const guardState = historyGuardRef.current
        const generation = guardState.generation + 1
        guardState.generation = generation
        guardState.leaving = false
        const pushSentinel = (): void => {
            const state = {...(window.history.state ?? {}), __directwerkDirtyGuard: true}
            window.history.pushState(state, '', window.location.href)
            guardState.sentinelHref = window.location.href
        }
        // Browser Back/Forward is a popstate client navigation, not an unload or anchor click
        // (#1547). A sentinel entry absorbs the first Back so we confirm before the router leaves.
        if (guardState.sentinelHref === null) {
            const state = window.history.state as {__directwerkDirtyGuard?: boolean} | null
            if (state?.__directwerkDirtyGuard === true) {
                // Reloading a dirty editor keeps the sentinel state on the current entry.
                guardState.sentinelHref = window.location.href
            } else {
                pushSentinel()
            }
        }
        const guard = (event: BeforeUnloadEvent): void => {
            if (guardState.leaving) {
                return
            }
            event.preventDefault()
            event.returnValue = ''
        }
        // In-app navigation never unloads the document, so the back link and side nav need their
        // own guard while the draft is dirty (#1056 review).
        const onClick = (event: MouseEvent): void => {
            if (event.defaultPrevented || event.button !== 0 ||
                event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return
            }
            const anchor = (event.target as HTMLElement | null)?.closest?.('a')
            if (anchor === null || anchor === undefined) {
                return
            }
            const href = anchor.getAttribute('href')
            if (href === null || href.startsWith('#') || anchor.target === '_blank') {
                return
            }
            const url = new URL(anchor.href, window.location.href)
            if (url.origin !== window.location.origin) {
                return
            }
            if (!window.confirm('Ungespeicherte Änderungen verwerfen?')) {
                event.preventDefault()
                event.stopPropagation()
            } else {
                event.preventDefault()
                event.stopPropagation()
                navigateReplacingGuard(`${url.pathname}${url.search}${url.hash}`)
            }
        }
        const onPopState = (event: PopStateEvent): void => {
            if (guardState.ignorePopState) {
                guardState.ignorePopState = false
                return
            }
            const state = event.state as {__directwerkDirtyGuard?: boolean} | null
            if (state?.__directwerkDirtyGuard === true) {
                return
            }
            guardState.sentinelHref = null
            if (window.confirm('Ungespeicherte Änderungen verwerfen?')) {
                guardState.leaving = true
                guardState.ignorePopState = true
                window.history.back()
                return
            }
            pushSentinel()
        }
        window.addEventListener('beforeunload', guard)
        document.addEventListener('click', onClick, true)
        window.addEventListener('popstate', onPopState)
        return () => {
            window.removeEventListener('beforeunload', guard)
            document.removeEventListener('click', onClick, true)
            window.removeEventListener('popstate', onPopState)
            // Deferred so a StrictMode cleanup/setup pair reuses the sentinel instead of popping it.
            queueMicrotask(() => {
                if (guardState.generation !== generation || guardState.leaving) {
                    return
                }
                if (guardState.sentinelHref !== null &&
                    window.location.href === guardState.sentinelHref) {
                    guardState.sentinelHref = null
                    window.history.back()
                }
            })
        }
    }, [isDirty, navigateReplacingGuard, replaceLocationNow])

    useDraftAutosave({
        enabled: publicationId !== undefined && isEditableStatus(publication?.status),
        isDirty,
        isSaving: isSaving || isAutosaving || autosaveBlocked,
        canSave: canAutosave,
        onSave: async () => {
            await save({autosave: true})
        },
        revision: dirtyRevision,
    })

    const runWorkflow = useCallback(
        async (
            action: (current: T) => Promise<T>,
            options?: {persistTags?: boolean},
        ) => {
            setIsSaving(true)
            setErrorMessage(null)
            try {
                const status = publicationRef.current?.status ?? 'DRAFT'
                let current: T | null
                if (
                    publicationId === undefined ||
                    status === 'DRAFT' ||
                    status === 'PUBLISHED'
                ) {
                    current = await save({fromWorkflow: true})
                } else {
                    current = publicationRef.current
                }
                if (current === null) {
                    return
                }

                if (options?.persistTags === true && persistTags !== undefined) {
                    current = await persistTags(current)
                }
                const next = await action(current)
                onWorkflowComplete?.(next)
                publicationRef.current = next
                setIsDirty(false)
            } catch (error) {
                if (authRedirect(error)) {
                    return
                }
                setErrorMessage(
                    error instanceof Error ? error.message : 'Aktion fehlgeschlagen.',
                )
            } finally {
                setIsSaving(false)
            }
        },
        [authRedirect, onWorkflowComplete, persistTags, publicationId, save],
    )

    return {
        isSaving,
        errorMessage,
        setErrorMessage,
        saveHint,
        isDirty,
        markDirty,
        save,
        runWorkflow,
    }
}
