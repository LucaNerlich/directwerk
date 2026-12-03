'use client'

import {useCallback, useState, type Dispatch, type SetStateAction} from 'react'

import type {PublicationStatus} from '@directwerk/api/types'

export interface PublicationBulkActionLabels {
    publishSuccess: (count: number) => string
    publishPartial: (successCount: number, failureCount: number) => string
    unpublishSuccess: (count: number) => string
    unpublishPartial: (successCount: number, failureCount: number) => string
    deleteSuccess: (count: number) => string
    publishError: string
    unpublishError: string
    deleteError: string
    noPublishable: string
    noUnpublishable: string
}

export interface PublicationBulkSettledResult<T> {
    updated: T[]
    failures: Array<{id: number; reason: unknown}>
}

/**
 * Wraps an atomic bulk endpoint (which returns every updated row or throws) in the
 * one settled shape the hook speaks. Endpoints that can partially fail already
 * return this shape.
 */
export async function settledBulkResult<T>(
    request: Promise<T[]>,
): Promise<PublicationBulkSettledResult<T>> {
    const updated = await request
    return {updated, failures: []}
}

export async function runSequentialPublicationBulkAction<T>(
    ids: number[],
    action: (id: number) => Promise<T>,
): Promise<PublicationBulkSettledResult<T>> {
    const updated: T[] = []
    const failures: PublicationBulkSettledResult<T>['failures'] = []

    for (const id of ids) {
        try {
            updated.push(await action(id))
        } catch (reason) {
            failures.push({id, reason})
        }
    }

    return {updated, failures}
}

const BULK_ACTION_LIMIT = 100

export function usePublicationBulkActions<T extends {
    id: number
    title: string
    status: PublicationStatus
}>({
    items,
    selectedIds,
    publishMany,
    unpublishMany,
    removeMany,
    setItems,
    clearSelection,
    retainSelection,
    labels,
    authRedirect,
    errorMessage,
    setErrorMessage,
    statusMessage,
    setStatusMessage,
    beginActionEpoch,
    isActionEpoch,
    isPublishEligible,
    isUnpublishEligible,
}: {
    items: T[]
    selectedIds: Set<number>
    publishMany: (ids: number[]) => Promise<PublicationBulkSettledResult<T>>
    unpublishMany: (ids: number[]) => Promise<PublicationBulkSettledResult<T>>
    removeMany?: (ids: number[]) => Promise<number[]>
    setItems: Dispatch<SetStateAction<T[]>>
    clearSelection: () => void
    retainSelection?: (ids: number[]) => void
    labels: PublicationBulkActionLabels
    authRedirect: (error: unknown) => boolean
    errorMessage: string | null
    setErrorMessage: Dispatch<SetStateAction<string | null>>
    statusMessage: string | null
    setStatusMessage: Dispatch<SetStateAction<string | null>>
    beginActionEpoch: () => number
    isActionEpoch: (epoch: number) => boolean
    isPublishEligible?: (item: T) => boolean
    isUnpublishEligible?: (item: T) => boolean
}) {
    const [isBulkBusy, setIsBulkBusy] = useState(false)

    const clearActionMessages = useCallback(() => {
        setErrorMessage(null)
        setStatusMessage(null)
    }, [setErrorMessage, setStatusMessage])

    const setActionError = useCallback(
        (message: string) => {
            setStatusMessage(null)
            setErrorMessage(message)
        },
        [setErrorMessage, setStatusMessage],
    )

    const selectedItems = items.filter((item) => selectedIds.has(item.id))
    // Eligibility is an action gate, not a selection gate: an ineligible DRAFT must still be
    // selectable for delete/edit (#1396).
    const publishableCount = selectedItems.filter(
        (item) => item.status === 'DRAFT' && (isPublishEligible?.(item) ?? true),
    ).length
    const unpublishableCount = selectedItems.filter(
        (item) => item.status === 'PUBLISHED' && (isUnpublishEligible?.(item) ?? true),
    ).length

    const runBulkAction = useCallback(
        async (
            eligible: T[],
            action: (id: number) => Promise<T>,
            successMessage: (count: number) => string,
            partialMessage: (successCount: number, failureCount: number) => string,
            errorMessageText: string,
        ) => {
            if (eligible.length === 0) {
                return
            }

            const epoch = beginActionEpoch()
            setIsBulkBusy(true)
            clearActionMessages()

            try {
                const updates = new Map<number, T>()
                let successCount = 0
                let failureCount = 0
                let lastError: string | null = null
                const failedIds: number[] = []

                for (const item of eligible) {
                    try {
                        const updated = await action(item.id)
                        updates.set(item.id, updated)
                        successCount += 1
                    } catch (error) {
                        if (authRedirect(error)) {
                            return
                        }
                        failureCount += 1
                        failedIds.push(item.id)
                        lastError =
                            error instanceof Error ? error.message : errorMessageText
                    }
                }

                if (updates.size > 0) {
                    setItems((current) =>
                        current.map((entry) => updates.get(entry.id) ?? entry),
                    )
                }

                if (!isActionEpoch(epoch)) {
                    return
                }

                if (successCount > 0 && failureCount === 0) {
                    setStatusMessage(successMessage(successCount))
                    clearSelection()
                } else if (successCount > 0 && failureCount > 0) {
                    // Issue #429: mirror the parallel path, which narrows the selection to the
                    // failures so the user does not have to re-find which rows failed.
                    retainSelection?.(failedIds)
                    setStatusMessage(partialMessage(successCount, failureCount))
                } else if (lastError !== null) {
                    setActionError(lastError)
                }
            } finally {
                setIsBulkBusy(false)
            }
        },
        [
            authRedirect,
            beginActionEpoch,
            clearActionMessages,
            clearSelection,
            isActionEpoch,
            retainSelection,
            setActionError,
            setItems,
            setStatusMessage,
        ],
    )

    const runBulkRequest = useCallback(
        async (
            ids: number[],
            request: (ids: number[]) => Promise<PublicationBulkSettledResult<T>>,
            successMessage: (count: number) => string,
            partialMessage: (successCount: number, failureCount: number) => string,
            errorMessageText: string,
        ) => {
            const epoch = beginActionEpoch()
            setIsBulkBusy(true)
            clearActionMessages()

            try {
                // The API caps a bulk body at 100 ids; a "select all" over a second page
                // otherwise fails the whole request with a 400.
                const updated: T[] = []
                const failures: Array<{id: number; reason: unknown}> = []
                const applySucceeded = (): void => {
                    const updates = new Map(updated.map((item) => [item.id, item] as const))
                    if (updates.size > 0) {
                        setItems((current) =>
                            current.map((entry) => updates.get(entry.id) ?? entry),
                        )
                    }
                    if (failures.length > 0) {
                        retainSelection?.(failures.map(({id}) => id))
                    }
                }
                try {
                    for (let from = 0; from < ids.length; from += BULK_ACTION_LIMIT) {
                        const settled = await request(ids.slice(from, from + BULK_ACTION_LIMIT))
                        updated.push(...settled.updated)
                        failures.push(...settled.failures)
                    }
                } catch (error) {
                    // Earlier chunks committed server-side; show them instead of a bare
                    // error that invites a retry of work already done.
                    applySucceeded()
                    throw error
                }
                applySucceeded()

                if (failures.some(({reason}) => authRedirect(reason))) {
                    return
                }
                if (!isActionEpoch(epoch)) {
                    return
                }
                if (failures.length === 0) {
                    setStatusMessage(successMessage(updated.length))
                    clearSelection()
                } else if (updated.length > 0) {
                    setStatusMessage(partialMessage(updated.length, failures.length))
                } else {
                    const reason = failures[failures.length - 1]?.reason
                    setActionError(
                        reason instanceof Error ? reason.message : errorMessageText,
                    )
                }
            } catch (error) {
                if (authRedirect(error)) {
                    return
                }
                if (!isActionEpoch(epoch)) {
                    return
                }
                setActionError(
                    error instanceof Error ? error.message : errorMessageText,
                )
            } finally {
                setIsBulkBusy(false)
            }
        },
        [
            authRedirect,
            beginActionEpoch,
            clearActionMessages,
            clearSelection,
            isActionEpoch,
            retainSelection,
            setActionError,
            setItems,
            setStatusMessage,
        ],
    )

    const handleBulkPublish = useCallback(async () => {
        const eligible = selectedItems.filter(
            (item) => item.status === 'DRAFT' && (isPublishEligible?.(item) ?? true),
        )
        if (eligible.length === 0) {
            setActionError(labels.noPublishable)
            return
        }
        await runBulkRequest(
            eligible.map((item) => item.id),
            publishMany,
            labels.publishSuccess,
            labels.publishPartial,
            labels.publishError,
        )
    }, [isPublishEligible, labels, publishMany, runBulkRequest, selectedItems, setActionError])

    const handleBulkUnpublish = useCallback(async () => {
        const eligible = selectedItems.filter(
            (item) => item.status === 'PUBLISHED' && (isUnpublishEligible?.(item) ?? true),
        )
        if (eligible.length === 0) {
            setActionError(labels.noUnpublishable)
            return
        }
        await runBulkRequest(
            eligible.map((item) => item.id),
            unpublishMany,
            labels.unpublishSuccess,
            labels.unpublishPartial,
            labels.unpublishError,
        )
    }, [isUnpublishEligible, labels, runBulkRequest, selectedItems, setActionError, unpublishMany])

    const handleBulkDelete = useCallback(async () => {
        if (removeMany === undefined || selectedItems.length === 0) {
            return
        }
        const epoch = beginActionEpoch()
        setIsBulkBusy(true)
        clearActionMessages()

        try {
            const deletedIds: number[] = []
            const ids = selectedItems.map((item) => item.id)
            const applyDeleted = (): void => {
                const deleted = new Set(deletedIds)
                if (deleted.size === 0) {
                    return
                }
                setItems((current) => current.filter((entry) => !deleted.has(entry.id)))
            }
            try {
                for (let from = 0; from < ids.length; from += BULK_ACTION_LIMIT) {
                    deletedIds.push(...(await removeMany(ids.slice(from, from + BULK_ACTION_LIMIT))))
                }
            } catch (error) {
                applyDeleted()
                throw error
            }
            applyDeleted()
            if (!isActionEpoch(epoch)) {
                return
            }
            setStatusMessage(labels.deleteSuccess(deletedIds.length))
            clearSelection()
        } catch (error) {
            if (authRedirect(error)) {
                return
            }
            if (!isActionEpoch(epoch)) {
                return
            }
            setActionError(
                error instanceof Error ? error.message : labels.deleteError,
            )
        } finally {
            setIsBulkBusy(false)
        }
    }, [
        authRedirect,
        beginActionEpoch,
        clearActionMessages,
        clearSelection,
        isActionEpoch,
        labels,
        removeMany,
        selectedItems,
        setActionError,
        setItems,
        setStatusMessage,
    ])

    return {
        isBulkBusy,
        bulkErrorMessage: errorMessage,
        bulkStatusMessage: statusMessage,
        publishableCount,
        unpublishableCount,
        runBulkEdit: runBulkAction,
        handleBulkPublish,
        handleBulkUnpublish,
        handleBulkDelete: removeMany === undefined ? null : handleBulkDelete,
    }
}
