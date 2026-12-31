'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

const dropzoneStyles = style({
    borderRadius: 'xl',
    borderWidth: {default: 0, isDragging: 1},
    borderStyle: 'dashed',
    paddingX: 24,
    paddingY: 32,
    textAlign: 'center',
    font: 'body-sm',
    outlineStyle: 'none',
    transition: 'colors',
    borderColor: {
        default: 'gray-300',
        isDragging: 'accent-900',
    },
    backgroundColor: {
        default: 'neutral-subtle',
        isDragging: 'accent-subtle',
    },
})

import SelectControl from '@/components/studio/SelectControl'
import UploadProgress from '@/components/media/UploadProgress'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Checkbox} from '@directwerk/ui/components/checkbox'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import type {EntityListViewItem} from '@directwerk/ui/components/entity-list-view'
import {Input} from '@directwerk/ui/components/input'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {useEntityListSelection} from '@directwerk/ui/hooks/use-entity-list-selection'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import {useId, useMemo, useEffect, useRef, useState, type ChangeEvent, type DragEvent} from 'react'
import {useRouter} from 'next/navigation'

import {
    createMediaFolder,
    deleteMedia,
    deleteMediaFolder,
    getMediaPreviewUrl,
    getMediaUploadLimits,
    listMedia,
    listMediaFolders,
    moveMediaAsset,
    moveMediaFolder,
    renameMediaAsset,
    renameMediaFolder,
    type MediaFolderDeleteMode,
} from '@/lib/api/mediaApi'
import type {MediaAsset, MediaFolder, MediaUploadLimits} from '@directwerk/api/types'
import {filterAssetsByQuery} from '@/lib/media/assetSearch'
import {MEDIA_TYPE_LIMITS, mediaLimitLabelFor, resolveMediaLimits} from '@/lib/media/limits'
import {
    assetFolderId,
    childFolders,
    descendantFolderIds,
    folderErrorMessage,
    folderParentId,
    folderPath,
    folderTileAssetCount,
} from '@/lib/media/folders'
import MediaAudioPreview from '@/components/media/MediaAudioPreview'
import MediaAssetDetailPanel from '@/components/media/MediaAssetDetailPanel'
import MediaFolderDeleteDialog from '@/components/media/MediaFolderDeleteDialog'
import MediaAssetRenameDialog from '@/components/media/MediaAssetRenameDialog'
import MediaFolderDialog from '@/components/media/MediaFolderDialog'
import MediaMoveDialog from '@/components/media/MediaMoveDialog'
import {uploadMediaFile} from '@/lib/media/upload'
import {formatBytes} from '@directwerk/api/format/bytes'
import {assetTypeLabel, mediaStatusLabel, visibilityLabel} from '@/lib/subscription/displayLabels'
import {getClientTenantHost} from '@directwerk/api/tenant'
import {safeImageSrc} from '@/lib/url/safeUrl'
import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'

function resolveAssetType(
    file: File,
): 'AUDIO' | 'IMAGE' | 'VIDEO' | 'DOCUMENT' | null {
    const mime = file.type.toLowerCase()
    if (mime.startsWith('audio/')) {
        return 'AUDIO'
    }
    if (mime.startsWith('image/')) {
        return 'IMAGE'
    }
    if (mime.startsWith('video/')) {
        return 'VIDEO'
    }
    const name = file.name.toLowerCase()
    if (
        mime === 'application/pdf' ||
        mime === 'application/msword' ||
        mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        name.endsWith('.pdf') ||
        name.endsWith('.doc') ||
        name.endsWith('.docx')
    ) {
        return 'DOCUMENT'
    }
    return null
}

function needsPrivatePreview(
    asset: MediaAsset,
    previewUrls: Record<number, string>,
): boolean {
    return (
        asset.assetType === 'IMAGE' &&
        asset.cdnUrl == null &&
        asset.status === 'READY' &&
        previewUrls[asset.id] === undefined
    )
}

/**
 * Fetches presigned preview URLs through a small worker pool so a library full of
 * private images cannot fire dozens of presign requests simultaneously.
 * Returns {id, url} pairs; assets whose fetch failed are simply absent.
 */
async function fetchPreviewUrls(
    assetIds: number[],
    concurrency = 4,
): Promise<Record<number, string>> {
    const urls: Record<number, string> = {}
    let cursor = 0

    async function worker(): Promise<void> {
        while (cursor < assetIds.length) {
            const assetId = assetIds[cursor]
            cursor += 1
            try {
                urls[assetId] = await getMediaPreviewUrl( assetId)
            } catch {
                // Keep the placeholder for this asset.
            }
        }
    }

    await Promise.all(
        Array.from({length: Math.min(concurrency, assetIds.length)}, () => worker()),
    )
    return urls
}

const MEDIA_PAGE_SIZE = 100

export default function MediaLibraryClient(): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.media
    const labels = dict.common.labels
    const folderErrorLabels = {
        alreadyExists: m.diesemOrtGibtBereitsOrdnerDiesem,
        maxDepth: m.maximaleOrdnertiefe8EbenenErreicht,
        cycle: m.ablageortWuerdeKreisErzeugen,
        ownParent: m.ordnerSichSelbstVerschoben,
        nameRequired: m.ordnernamenEingeben,
        nameTooLong: m.ordnernamenDarfHoechstens255ZeichenLang,
        actionFailed: dict.common.actionFailed,
    }
    const router = useRouter()
    const authRedirect = useAuthRequired()
    const searchId = useId()
    const fileInputRef = useRef<HTMLInputElement>(null)
    const mountedRef = useRef(true)
    const loadSequenceRef = useRef(0)
    const folderViewRef = useRef<number | null>(null)
    const includeSubfoldersRef = useRef(false)
    const orphanOnlyRef = useRef(false)
    const searchQueryRef = useRef('')
    const reloadScopeRef = useRef<string | null>(null)
    const [assets, setAssets] = useState<MediaAsset[]>([])
    // The endpoint pages with offset/limit (media-library pages are capped at 100 rows).
    const [hasMoreAssets, setHasMoreAssets] = useState(false)
    const [folders, setFolders] = useState<MediaFolder[]>([])
    const [uploadLimits, setUploadLimits] = useState(() => MEDIA_TYPE_LIMITS)
    const [previewUrls, setPreviewUrls] = useState<Record<number, string>>({})
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [isBusy, setIsBusy] = useState(false)
    const [isDragging, setIsDragging] = useState(false)
    const [reloadToken, setReloadToken] = useState(0)
    const [typeFilter, setTypeFilter] = useState('')
    const [statusFilter, setStatusFilter] = useState('')
    const [orphanOnly, setOrphanOnly] = useState(false)
    const [filenameQuery, setFilenameQuery] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [folderView, setFolderView] = useState<number | null>(null)
    const [includeSubfolders, setIncludeSubfolders] = useState(false)
    const [folderDialog, setFolderDialog] = useState<
        {mode: 'create'} | {mode: 'rename'; folder: MediaFolder} | null
    >(null)
    const [moveState, setMoveState] = useState<
        {assets: MediaAsset[]; title: string} | null
    >(null)
    const [moveFolderState, setMoveFolderState] = useState<MediaFolder | null>(null)
    const moveExcludeFolderIds = useMemo(
        () =>
            moveFolderState === null
                ? undefined
                : new Set([
                      moveFolderState.id,
                      ...descendantFolderIds(folders, moveFolderState.id),
                  ]),
        [folders, moveFolderState],
    )
    const [deleteFolderTarget, setDeleteFolderTarget] = useState<MediaFolder | null>(null)
    const [renameAssetTarget, setRenameAssetTarget] = useState<MediaAsset | null>(null)
    const [detailAsset, setDetailAsset] = useState<MediaAsset | null>(null)
    const [renameAssetError, setRenameAssetError] = useState<string | null>(null)
    const [folderDialogError, setFolderDialogError] = useState<string | null>(null)
    const [uploadProgress, setUploadProgress] = useState<{file: File; progress: number} | null>(
        null,
    )
    const [failedUpload, setFailedUpload] = useState<{file: File} | null>(null)
    const {viewMode, setViewMode} = useListViewMode('grid')

    // Keep the refs current so a reload started before the user navigated (e.g. the post-upload
    // refresh) loads the folder they are looking at now (issue #587).
    useEffect(() => {
        folderViewRef.current = folderView
    }, [folderView])
    useEffect(() => {
        includeSubfoldersRef.current = includeSubfolders
    }, [includeSubfolders])
    useEffect(() => {
        orphanOnlyRef.current = orphanOnly
    }, [orphanOnly])
    useEffect(() => {
        searchQueryRef.current = searchQuery
    }, [searchQuery])
    useEffect(() => {
        const trimmed = filenameQuery.trim()
        if (trimmed === '') {
            setSearchQuery('')
            return
        }
        const handle = setTimeout(() => setSearchQuery(trimmed), 300)
        return () => clearTimeout(handle)
    }, [filenameQuery])

    async function loadMoreAssets(): Promise<void> {
        const sequence = loadSequenceRef.current
        const currentFolderView = folderViewRef.current
        const currentIncludeSubfolders = includeSubfoldersRef.current
        const currentOrphanOnly = orphanOnlyRef.current
        const currentSearchQuery = searchQueryRef.current
        setIsBusy(true)
        setErrorMessage(null)
        try {
            const page = await listMedia({
                limit: MEDIA_PAGE_SIZE,
                offset: assets.length,
                folderId: currentFolderView ?? undefined,
                recursive: currentIncludeSubfolders,
                unassignedOnly: currentFolderView === null && !currentIncludeSubfolders,
                ...(currentOrphanOnly ? {unreferencedOnly: true} : {}),
                ...(currentSearchQuery !== '' ? {q: currentSearchQuery} : {}),
            })
            if (sequence !== loadSequenceRef.current) {
                // A folder/filter change started a reload while this page was in flight; the
                // old page belongs to the previous result set (#1059).
                return
            }
            const knownIds = new Set(assets.map((asset) => asset.id))
            const appended = page.filter((item) => !knownIds.has(item.id))
            setAssets((current) => [
                ...current,
                ...page.filter((item) => !current.some((existing) => existing.id === item.id)),
            ])
            setHasMoreAssets(page.length === MEDIA_PAGE_SIZE)
            // Page 1 gets its presigned previews in reload(); later pages need the same fetch or
            // private images render as placeholders (#1413). Only rows actually appended need
            // a preview; duplicates already carry one.
            const morePrivateImageIds = appended
                .filter((asset) => needsPrivatePreview(asset, previewUrls))
                .map((asset) => asset.id)
            if (morePrivateImageIds.length > 0) {
                void fetchPreviewUrls(morePrivateImageIds).then((urls) => {
                    if (!mountedRef.current || Object.keys(urls).length === 0) {
                        return
                    }
                    setPreviewUrls((prev) => ({...prev, ...urls}))
                })
            }
        } catch (error) {
            if (authRedirect(error)) {
                return
            }
            if (sequence !== loadSequenceRef.current) {
                // A reload for a new result set already started; this page's failure is stale.
                return
            }
            setFailedUpload(null)
            setErrorMessage(
                error instanceof Error ? error.message : m.medienKonntenGeladen,
            )
        } finally {
            setIsBusy(false)
        }
    }

    async function reload(): Promise<void> {
        const sequence = ++loadSequenceRef.current
        const currentFolderView = folderViewRef.current
        const currentIncludeSubfolders = includeSubfoldersRef.current
        const currentOrphanOnly = orphanOnlyRef.current
        const currentSearchQuery = searchQueryRef.current
        let result: [MediaAsset[], MediaFolder[]]
        try {
            result = await Promise.all([
                listMedia( {
                    limit: MEDIA_PAGE_SIZE,
                    offset: 0,
                    folderId: currentFolderView ?? undefined,
                    recursive: currentIncludeSubfolders,
                    unassignedOnly: currentFolderView === null && !currentIncludeSubfolders,
                    ...(currentOrphanOnly ? {unreferencedOnly: true} : {}),
                    ...(currentSearchQuery !== '' ? {q: currentSearchQuery} : {}),
                }),
                listMediaFolders(),
            ])
        } catch (error) {
            // A failed post-upload reload has no effect catch of its own, so a superseding
            // load must end its own skeleton here instead of leaving it up forever.
            if (sequence === loadSequenceRef.current && mountedRef.current) {
                setIsLoading(false)
            }
            throw error
        }
        const [assetResult, folderResult] = result
        // Limits are display hints only — the backend enforces the truth, so a
        // failed fetch keeps the platform defaults instead of failing the page.
        let effective: MediaUploadLimits | null = null
        try {
            effective = await getMediaUploadLimits()
        } catch {
            effective = null
        }
        // Issue #587: a slower, older response must not overwrite a newer load.
        // Only the load whose rows are applied may end the skeleton: a discarded response must
        // not show the previous folder's (empty) list, and an upload reload that supersedes the
        // effect's load still has to clear it.
        if (sequence !== loadSequenceRef.current || !mountedRef.current) {
            return
        }
        setAssets(assetResult)
        setHasMoreAssets(assetResult.length === MEDIA_PAGE_SIZE)
        setFolders(folderResult)
        setUploadLimits(resolveMediaLimits(effective))

        const privateImageIds = assetResult
            .filter((asset) => needsPrivatePreview(asset, previewUrls))
            .map((asset) => asset.id)
        if (privateImageIds.length > 0) {
            void fetchPreviewUrls(privateImageIds).then(
                (urls) => {
                    if (!mountedRef.current || Object.keys(urls).length === 0) {
                        return
                    }
                    setPreviewUrls((prev) => ({...prev, ...urls}))
                },
            )
        }
        setIsLoading(false)
    }

    useEffect(() => {
        mountedRef.current = true
        let active = true

        const scope = `${folderView}|${includeSubfolders}|${orphanOnly}|${reloadToken}`
        if (reloadScopeRef.current !== scope) {
            reloadScopeRef.current = scope
            setIsLoading(true)
        }
        setErrorMessage(null)
        reload()
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (authRedirect(error)) return
                setErrorMessage(
                    error instanceof Error ? error.message : m.medienKonntenGeladen,
                )
                setIsLoading(false)
            })

        return () => {
            active = false
            mountedRef.current = false
        }
    }, [folderView, includeSubfolders, orphanOnly, reloadToken, router, searchQuery])

    async function uploadFile(file: File | undefined): Promise<void> {
        if (file === undefined) {
            return
        }

        const assetType = resolveAssetType(file)
        if (assetType === null) {
            setErrorMessage(m.audioBilderVideoDokumentePdfDoc)
            return
        }

        setIsBusy(true)
        setErrorMessage(null)
        setStatusMessage(null)
        setFailedUpload(null)
        setUploadProgress({file, progress: 0})

        try {
            await uploadMediaFile(getClientTenantHost(), file, {
                assetType,
                visibility: 'PRIVATE',
                folderId: folderView ?? undefined,
                limits: uploadLimits,
                onProgress: (percent) => {
                    if (mountedRef.current) {
                        setUploadProgress({file, progress: percent})
                    }
                },
            })
            if (!mountedRef.current) {
                return
            }
            // Refresh failure is not upload failure: a retry here would upload the same file
            // again and create a duplicate asset (#1439).
            try {
                await reload()
            } catch (error) {
                if (authRedirect(error)) return
                if (!mountedRef.current) {
                    return
                }
                setStatusMessage(
                    t(m.hochgeladenListeNichtAktualisiert, {name: file.name}),
                )
                return
            }
            if (!mountedRef.current) {
                return
            }
            setStatusMessage(t(m.hochgeladen, {'file.name': file.name}))
        } catch (error: unknown) {
            if (!mountedRef.current) {
                return
            }
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : m.uploadFehlgeschlagen,
            )
            setFailedUpload({file})
        } finally {
            if (mountedRef.current) {
                setIsBusy(false)
                setUploadProgress(null)
            }
        }
    }

    async function handleUpload(event: ChangeEvent<HTMLInputElement>): Promise<void> {
        const file = event.target.files?.[0]
        event.target.value = ''
        await uploadFile(file)
    }

    function handleDragOver(event: DragEvent<HTMLDivElement>): void {
        event.preventDefault()
        event.stopPropagation()
        if (!isBusy) {
            setIsDragging(true)
        }
    }

    function handleDragLeave(event: DragEvent<HTMLDivElement>): void {
        event.preventDefault()
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setIsDragging(false)
        }
    }

    function handleDrop(event: DragEvent<HTMLDivElement>): void {
        event.preventDefault()
        event.stopPropagation()
        setIsDragging(false)
        if (isBusy) {
            return
        }
        void uploadFile(event.dataTransfer.files[0])
    }

    async function handleBulkDeletePending(): Promise<void> {
        const pending = assets.filter((asset) => asset.status === 'PENDING')
        if (pending.length === 0) {
            setStatusMessage(m.keineAusstehendenUploadsEntfernen)
            return
        }
        if (
            !window.confirm(
                t(m.ausstehendeUploadSEndgueltigLoeschen, {'pending.length': pending.length}),
            )
        ) {
            return
        }

        await deleteAssets(
            pending,
            (count) => t(m.ausstehendeUploadSEntfernt, {count}),
        )
    }

    async function handleDelete(assetId: number): Promise<void> {
        if (!window.confirm(m.dateiEndgueltigLoeschenBestaetigung)) {
            return
        }
        setFailedUpload(null)
        setIsBusy(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            await deleteMedia( assetId)
            // Reload so folder tiles pick up fresh API assetCount (not stale optimistic list).
            try {
                await reload()
            } catch (error) {
                if (authRedirect(error)) {
                    return
                }
                setErrorMessage(m.mediumGeloeschtListeNichtNeuGeladen)
                return
            }
            if (!mountedRef.current) {
                return
            }
            setStatusMessage(m.mediumGeloescht)
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : m.loeschenFehlgeschlagen,
            )
        } finally {
            setIsBusy(false)
        }
    }

    async function handleRenameAsset(filename: string): Promise<void> {
        if (renameAssetTarget === null) {
            return
        }
        const target = renameAssetTarget
        setIsBusy(true)
        setRenameAssetError(null)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            const renamed = await renameMediaAsset( target.id, filename)
            setAssets((current) =>
                current.map((item) => (item.id === renamed.id ? renamed : item)),
            )
            setRenameAssetTarget(null)
            setStatusMessage(
                t(m.dateiUmbenannt, {
                    filename: renamed.originalFilename ?? String(renamed.id),
                }),
            )
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setRenameAssetError(
                error instanceof Error ? error.message : m.umbenennenFehlgeschlagen,
            )
        } finally {
            setIsBusy(false)
        }
    }

    const visibleAssets = useMemo(() => {
        const acceptedFolders = new Set<number | null>()
        if (folderView === null) {
            acceptedFolders.add(null)
            if (includeSubfolders) {
                for (const folder of folders) {
                    acceptedFolders.add(folder.id)
                }
            }
        } else {
            acceptedFolders.add(folderView)
            if (includeSubfolders) {
                for (const id of descendantFolderIds(folders, folderView)) {
                    acceptedFolders.add(id)
                }
            }
        }
        const scoped = assets.filter((asset) => {
            if (typeFilter.length > 0 && asset.assetType !== typeFilter) {
                return false
            }
            if (statusFilter.length > 0 && asset.status !== statusFilter) {
                return false
            }
            return acceptedFolders.has(assetFolderId(asset))
        })
        return filterAssetsByQuery(scoped, filenameQuery)
    }, [assets, filenameQuery, folders, folderView, includeSubfolders, statusFilter, typeFilter])

    const visibleAssetIds = useMemo(
        () => visibleAssets.map((asset) => asset.id),
        [visibleAssets],
    )

    const {
        selectedIds,
        selectedCount,
        allSelected,
        toggleSelection,
        toggleSelectAll,
        clearSelection,
    } = useEntityListSelection<number>(visibleAssetIds)

    async function deleteAssets(
        targets: MediaAsset[],
        successMessage: (count: number) => string,
        onSettled?: (failureCount: number) => void,
    ): Promise<void> {
        setIsBusy(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            const results = await Promise.allSettled(
                targets.map((asset) => deleteMedia( asset.id)),
            )
            const deletedIds = new Set(
                targets
                    .filter((_, index) => results[index].status === 'fulfilled')
                    .map((asset) => asset.id),
            )
            const rejected = targets
                .map((asset, index) => ({asset, result: results[index]}))
                .filter(
                    (entry): entry is {
                        asset: MediaAsset
                        result: PromiseRejectedResult
                    } => entry.result.status === 'rejected',
                )

            onSettled?.(rejected.length)

            if (deletedIds.size > 0) {
                // Reload so folder tiles pick up fresh API assetCount (not stale optimistic list).
                // The mutation already succeeded: a failing reload must not hide it (#1060).
                try {
                    await reload()
                } catch (error) {
                    if (authRedirect(error)) {
                        return
                    }
                    setErrorMessage(m.geloeschtListeNichtNeuGeladen)
                    return
                }
                if (!mountedRef.current) {
                    return
                }
                setStatusMessage(successMessage(deletedIds.size))
            }
            if (rejected.length > 0) {
                if (rejected.some(({result}) => authRedirect(result.reason))) return
                setFailedUpload(null)
            setErrorMessage(
                    t(m.loeschenFehlgeschlagenMedienIds, {
                        ids: rejected.map(({asset}) => asset.id).join(', '),
                    }),
                )
            }
        } finally {
            setIsBusy(false)
        }
    }

    async function handleBulkDeleteSelected(): Promise<void> {
        const selected = visibleAssets.filter((asset) => selectedIds.has(asset.id))
        if (selected.length === 0) {
            return
        }
        if (
            !window.confirm(
                t(m.ausgewaehlteDateiEnEndgueltigLoeschen, {'selected.length': selected.length}),
            )
        ) {
            return
        }

        await deleteAssets(
            selected,
            (count) => t(m.mediumMedienGeloescht, {count}),
            (failureCount) => {
                if (failureCount === 0) {
                    clearSelection()
                }
            },
        )
    }

    function openFolderDialog(dialog: {mode: 'create'} | {mode: 'rename'; folder: MediaFolder}): void {
        setFolderDialogError(null)
        setFolderDialog(dialog)
    }

    async function handleFolderSubmit(name: string, parentId: number | null): Promise<void> {
        if (folderDialog === null) {
            return
        }
        setIsBusy(true)
        setFolderDialogError(null)
        try {
            const folder =
                folderDialog.mode === 'create'
                    ? await createMediaFolder( name, parentId)
                    : await renameMediaFolder( folderDialog.folder.id, name)
            setFolders((current) => {
                const next = current.filter((entry) => entry.id !== folder.id)
                return [...next, folder]
            })
            setFolderDialog(null)
            setStatusMessage(
                folderDialog.mode === 'create'
                    ? t(m.ordnerAngelegt, {'folder.name': folder.name})
                    : t(m.ordnerUmbenannt, {'folder.name': folder.name}),
            )
        } catch (error) {
            if (authRedirect(error)) return
            setFolderDialogError(folderErrorMessage(error, folderErrorLabels))
        } finally {
            setIsBusy(false)
        }
    }

    async function handleMoveSubmit(targetId: number | null): Promise<void> {
        if (moveState === null && moveFolderState === null) {
            return
        }
        if (moveFolderState !== null) {
            const movedId = moveFolderState.id
            setIsBusy(true)
            setFolderDialogError(null)
            try {
                const moved = await moveMediaFolder( movedId, targetId)
                setFolders((current) =>
                    current.map((entry) => (entry.id === moved.id ? moved : entry)),
                )
                setMoveFolderState(null)
                setStatusMessage(t(m.ordnerVerschoben, {'moved.name': moved.name}))
            } catch (error) {
                if (authRedirect(error)) return
                setFolderDialogError(folderErrorMessage(error, folderErrorLabels))
            } finally {
                setIsBusy(false)
            }
            return
        }

        const targets = moveState?.assets ?? []
        setIsBusy(true)
        setFolderDialogError(null)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            const results = await Promise.allSettled(
                targets.map((asset) => moveMediaAsset( asset.id, targetId)),
            )
            const movedById = new Map<number, MediaAsset>()
            const failures: number[] = []
            results.forEach((result, index) => {
                if (result.status === 'fulfilled') {
                    movedById.set(result.value.id, result.value)
                } else {
                    failures.push(targets[index].id)
                }
            })
            if (movedById.size > 0) {
                // Reload so folder tiles pick up fresh API assetCount (not stale optimistic list).
                try {
                    await reload()
                } catch (error) {
                    if (authRedirect(error)) {
                        return
                    }
                    setFolderDialogError(m.verschobenListeNichtNeuGeladen)
                    return
                }
                if (!mountedRef.current) {
                    return
                }
                clearSelection()
            }
            if (failures.length === 0) {
                setMoveState(null)
                setStatusMessage(
                    targetId === null
                        ? t(m.dateiEnBibliothekVerschoben, {'movedById.size': movedById.size})
                        : t(m.dateiEnVerschoben, {'movedById.size': movedById.size}),
                )
            } else {
                if (results.some((result) => result.status === 'rejected'
                    && authRedirect((result as PromiseRejectedResult).reason))) {
                    return
                }
                setFailedUpload(null)
                setFolderDialogError(
                    t(m.verschiebenFehlgeschlagenMedienIds, {ids: failures.join(', ')}),
                )
            }
        } finally {
            setIsBusy(false)
        }
    }

    async function handleDeleteFolder(mode: MediaFolderDeleteMode): Promise<void> {
        if (deleteFolderTarget === null) {
            return
        }
        const target = deleteFolderTarget
        setIsBusy(true)
        setFolderDialogError(null)
        try {
            await deleteMediaFolder( target.id, mode)
            setDeleteFolderTarget(null)
            // Issue #412: setFolderView triggers the [folderView] load effect. Calling reload()
            // here would close over the *previous* render's folderView — i.e. the folder just
            // deleted — so it queried the deleted folder and flashed stale content.
            setFolderView(folderParentId(target))
            setStatusMessage(t(m.ordnerGeloescht, {'target.name': target.name}))
        } catch (error) {
            if (authRedirect(error)) return
            setFolderDialogError(folderErrorMessage(error, folderErrorLabels))
        } finally {
            setIsBusy(false)
        }
    }

    function rememberPreviewUrl(assetId: number, url: string): void {
        setPreviewUrls((prev) => {
            if (prev[assetId] === url) {
                return prev
            }
            return {...prev, [assetId]: url}
        })
    }

    function renderTypePlaceholder(assetType: string): React.JSX.Element {
        return (
            <div className={style({display: 'flex', aspectRatio: 'video', alignItems: 'center', justifyContent: 'center', borderRadius: 'default', backgroundColor: 'neutral-subtle', font: 'ui-xs', fontWeight: 'medium', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                {assetType}
            </div>
        )
    }

    function renderAudioPreview(asset: MediaAsset): React.JSX.Element {
        return (
            <MediaAudioPreview
                assetId={asset.id}
                cachedPreviewUrl={previewUrls[asset.id] ?? null}
                cdnUrl={asset.cdnUrl}
                onPreviewUrl={rememberPreviewUrl}
                status={asset.status}
            />
        )
    }

    function renderAssetPreview(asset: MediaAsset): React.JSX.Element {
        if (asset.assetType === 'AUDIO') {
            return renderAudioPreview(asset)
        }
        const imgSrc =
            safeImageSrc(asset.cdnUrl) ?? safeImageSrc(previewUrls[asset.id])
        if (asset.assetType === 'IMAGE' && imgSrc !== null) {
            return (
                <img
                    alt={asset.originalFilename ?? t(m.bildAlt, {id: asset.id})}
                    className={style({aspectRatio: 'video', width: 'full', borderRadius: 'default', objectFit: 'cover'})}
                    src={imgSrc}
                />
            )
        }
        return renderTypePlaceholder(asset.assetType)
    }

    function renderAssetMeta(asset: MediaAsset): React.JSX.Element {
        return (
            <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                {assetTypeLabel(asset.assetType, labels)} · {mediaStatusLabel(asset.status, labels)}
                {asset.visibility ? ` · ${visibilityLabel(asset.visibility, labels)}` : ''}
                {' · '}
                {formatBytes(asset.sizeBytes) ?? '—'}
            </p>
        )
    }

    const pendingCount = assets.filter((asset) => asset.status === 'PENDING').length
    const hasActiveFilters =
        typeFilter.length > 0 ||
        statusFilter.length > 0 ||
        orphanOnly ||
        filenameQuery.trim().length > 0
    const breadcrumb = folderPath(folders, folderView)
    const currentFolder =
        folderView !== null
            ? (folders.find((folder) => folder.id === folderView) ?? null)
            : null
    const visibleChildFolders = childFolders(folders, folderView)
    const currentFolderName =
        currentFolder !== null ? currentFolder.name : m.bibliothekTitle

    function resetFilters(): void {
        setTypeFilter('')
        setStatusFilter('')
        setOrphanOnly(false)
        setFilenameQuery('')
    }

    const mediaItems: EntityListViewItem<number>[] = visibleAssets.map((asset) => ({
        id: asset.id,
        title: asset.originalFilename ?? `Asset #${asset.id}`,
        trailing: (
            <Badge variant={asset.status === 'READY' ? 'secondary' : 'outline'}>
                {mediaStatusLabel(asset.status, labels)}
            </Badge>
        ),
        leading:
            viewMode === 'list' ? (
                <div className={style({size: 64, flexShrink: 0, overflow: 'hidden', borderRadius: 'default'})}>
                    {/* List thumbs are too small for controls; audio plays in `extra`. */}
                    {asset.assetType === 'AUDIO'
                        ? renderTypePlaceholder(asset.assetType)
                        : renderAssetPreview(asset)}
                </div>
            ) : undefined,
        extra:
            viewMode === 'grid' ? (
                <>
                    {renderAssetPreview(asset)}
                    {renderAssetMeta(asset)}
                </>
            ) : asset.assetType === 'AUDIO' ? (
                renderAudioPreview(asset)
            ) : undefined,
        description: viewMode === 'list' ? renderAssetMeta(asset) : undefined,
        actions: (
            <span className={style({display: 'flex', flexWrap: 'wrap', gap: 4})}>
                <Button
                    disabled={isBusy}
                    onClick={() => {
                        setDetailAsset(asset)
                    }}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {dict.media.details}
                </Button>
                <Button
                    disabled={isBusy}
                    onClick={() => {
                        setRenameAssetError(null)
                        setRenameAssetTarget(asset)
                    }}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {m.umbenennenAktion}
                </Button>
                <Button
                    disabled={isBusy}
                    onClick={() => {
                        setFolderDialogError(null)
                        setMoveState({
                            assets: [asset],
                            title: t(m.assetVerschiebenTitel, {
                                name: asset.originalFilename ?? `Asset #${asset.id}`,
                            }),
                        })
                    }}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {m.verschiebenAktion}
                </Button>
                <Button
                    disabled={isBusy}
                    onClick={() => {
                        void handleDelete(asset.id)
                    }}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {dict.common.delete}
                </Button>
            </span>
        ),
    }))

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader
                    eyebrow={m.medienEyebrow}
                    title={m.bibliothekTitle}
                    description={m.ladeAudioBilderDokumenteHochPer}
                />
                <p className={style({font: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loading}</p>
                <div className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)'}})} aria-hidden="true">
                    {[0, 1, 2].map((index) => (
                        <Skeleton className={style({height: 176, width: 'full'})} key={index} />
                    ))}
                </div>
            </PageStack>
        )
    }

    const uploadButton = (
        <Button
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            type="button"
        >
            {m.dateiHochladenButton}
        </Button>
    )

    return (
        <PageStack>
            <PageHeader
                eyebrow={m.medienEyebrow}
                title={m.bibliothekTitle}
                description={m.ladeAudioBilderDokumenteHochPer}
                actions={uploadButton}
            />

            <input
                ref={fileInputRef}
                accept="audio/*,image/*,video/*,.pdf,.doc,.docx"
                aria-hidden="true"
                disabled={isBusy}
                hidden
                onChange={(event) => {
                    void handleUpload(event)
                }}
                tabIndex={-1}
                type="file"
            />

            <div
                aria-disabled={isBusy}
                aria-label={m.dateiUploadPerDragAndDrop}
                className={dropzoneStyles({isDragging}) + ' dw-focus-ring'}
                onDragLeave={handleDragLeave}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                onKeyDown={(event) => {
                    if (isBusy) {
                        return
                    }
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        fileInputRef.current?.click()
                    }
                }}
                role="button"
                tabIndex={isBusy ? -1 : 0}
            >
                <p className={style({fontWeight: 'medium'})}>
                    {isDragging ? m.dateiHierAblegen : m.dateiHierherZiehen}
                </p>
                <p className={style({marginTop: 4, color: 'neutral-subdued'})}>
                    {m.dropzoneHinweis}
                    {folderView !== null && currentFolder !== null
                        ? ` ${t(m.uploadsLandenIn, {folderName: currentFolder.name})}`
                        : ''}
                </p>
                <p className={style({marginTop: 4, font: 'ui-xs', color: 'neutral-subdued'})}>
                    {t(m.limitsHinweis, {
                        audio: mediaLimitLabelFor(uploadLimits, 'AUDIO'),
                        video: mediaLimitLabelFor(uploadLimits, 'VIDEO'),
                        image: mediaLimitLabelFor(uploadLimits, 'IMAGE'),
                        document: mediaLimitLabelFor(uploadLimits, 'DOCUMENT'),
                    })}
                </p>
            </div>

            {uploadProgress !== null ? (
                <UploadProgress
                    file={uploadProgress.file}
                    progress={uploadProgress.progress}
                />
            ) : null}

            <section aria-labelledby="media-filter-heading" className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                <SectionHeader
                    id="media-filter-heading"
                    title={m.filterTitle}
                    description={t(m.dateienAngezeigtOrt, {
                        visible: visibleAssets.length,
                        total: assets.length,
                        location: currentFolderName,
                        suffix: includeSubfolders ? m.inklUnterordnerSuffix : '',
                    })}
                    action={
                        hasActiveFilters ? (
                            <Button onClick={resetFilters} size="sm" type="button" variant="ghost">
                                {dict.manage.resetFilters}
                            </Button>
                        ) : undefined
                    }
                />
                <label className={style({display: 'grid', gap: 8, font: 'body-sm', fontWeight: 'medium'})} htmlFor={searchId}>
                    <span className="sr-only">{dict.media.mediathekDurchsuchen}</span>
                    <Input
                        id={searchId}
                        onChange={(event) => setFilenameQuery(event.target.value)}
                        placeholder={dict.media.dateinameSuchen}
                        type="search"
                        value={filenameQuery}
                    />
                </label>
            <div className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)'}})}>
                <label className={style({display: 'grid', gap: 8, font: 'body-sm', fontWeight: 'medium'})} htmlFor="typeFilter">
                    {m.typFilternLabel}
                    <SelectControl
                        id="typeFilter"
                        onChange={(event) => setTypeFilter(event.target.value)}
                        value={typeFilter}
                    >
                        <option value="">{dict.common.all}</option>
                        <option value="AUDIO">{assetTypeLabel('AUDIO', labels)}</option>
                        <option value="IMAGE">{assetTypeLabel('IMAGE', labels)}</option>
                        <option value="VIDEO">{assetTypeLabel('VIDEO', labels)}</option>
                        <option value="DOCUMENT">{assetTypeLabel('DOCUMENT', labels)}</option>
                    </SelectControl>
                </label>
                <label className={style({display: 'grid', gap: 8, font: 'body-sm', fontWeight: 'medium'})} htmlFor="statusFilter">
                    {m.statusFilternLabel}
                    <SelectControl
                        id="statusFilter"
                        onChange={(event) => setStatusFilter(event.target.value)}
                        value={statusFilter}
                    >
                        <option value="">{dict.common.all}</option>
                        <option value="PENDING">{mediaStatusLabel('PENDING', labels)}</option>
                        <option value="READY">{mediaStatusLabel('READY', labels)}</option>
                        <option value="ARCHIVED">{mediaStatusLabel('ARCHIVED', labels)}</option>
                    </SelectControl>
                </label>
                <Checkbox
                    checked={orphanOnly}
                    className={style({alignItems: 'end', gap: 8, font: 'body-sm', fontWeight: 'medium'})}
                    id="orphanFilter"
                    onCheckedChange={(checked) => setOrphanOnly(checked === true)}
                >
                    {m.unverknuepfteDateien}
                </Checkbox>
                <Checkbox
                    checked={includeSubfolders}
                    className={style({alignItems: 'end', gap: 8, font: 'body-sm', fontWeight: 'medium'})}
                    id="subfolderFilter"
                    onCheckedChange={(checked) => setIncludeSubfolders(checked === true)}
                >
                    {m.unterordnerEinbeziehen}
                </Checkbox>
            </div>
            </section>

            <section aria-label={m.ordnerAria} className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4})}>
                    <nav aria-label={m.brotkrumenAria} className={style({display: 'flex', minWidth: 0, flexWrap: 'wrap', alignItems: 'center', gap: 4, font: 'body-sm'})}>
                        <Button
                            onClick={() => setFolderView(null)}
                            size="sm"
                            type="button"
                            variant={folderView === null ? 'secondary' : 'ghost'}
                        >
                            {m.bibliothekTitle}
                        </Button>
                        {breadcrumb.map((segment) => (
                            <span className={style({display: 'flex', alignItems: 'center', gap: 4})} key={segment.id}>
                                <span aria-hidden="true" className={style({color: 'neutral-subdued'})}>/</span>
                                <Button
                                    onClick={() => setFolderView(segment.id)}
                                    size="sm"
                                    type="button"
                                    variant={segment.id === folderView ? 'secondary' : 'ghost'}
                                >
                                    {segment.name}
                                </Button>
                            </span>
                        ))}
                    </nav>
                    <Button
                        className={style({marginStart: 'auto'})}
                        disabled={isBusy}
                        onClick={() => openFolderDialog({mode: 'create'})}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {m.neuerOrdner}
                    </Button>
                </div>
                {currentFolder !== null ? (
                    <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, font: 'body-sm'})}>
                        <span className={style({color: 'neutral-subdued'})}>
                            {t(m.ordnerVerwalten, {name: currentFolder.name})}
                        </span>
                        <Button
                            disabled={isBusy}
                            onClick={() => openFolderDialog({mode: 'rename', folder: currentFolder})}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {m.umbenennenAktion}
                        </Button>
                        <Button
                            disabled={isBusy}
                            onClick={() => {
                                setFolderDialogError(null)
                                setMoveFolderState(currentFolder)
                            }}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {m.verschiebenAktion}
                        </Button>
                        <Button
                            disabled={isBusy}
                            onClick={() => {
                                setFolderDialogError(null)
                                setDeleteFolderTarget(currentFolder)
                            }}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {dict.common.delete}
                        </Button>
                    </div>
                ) : null}
                {visibleChildFolders.length > 0 ? (
                    <ul className={style({display: 'grid', gap: 8, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)'}})}>
                        {visibleChildFolders.map((folder) => {
                            const fileCount = folderTileAssetCount(folder, assets)
                            const subCount = childFolders(folders, folder.id).length
                            return (
                                <li key={folder.id}>
                                    <button
                                        className={style({display: 'flex', width: 'full', flexDirection: 'column', gap: 4, borderRadius: 'lg', backgroundColor: 'neutral-subtle', padding: 12, textAlign: 'start', outlineStyle: 'none', transition: 'colors'}) + ' dw-focus-ring'}
                                        onClick={() => setFolderView(folder.id)}
                                        type="button"
                                    >
                                        <span className={style({truncate: true, font: 'body-sm', fontWeight: 'medium'})}>
                                            {folder.name}
                                        </span>
                                        <span className={style({font: 'ui-xs', color: 'neutral-subdued'})}>
                                            {fileCount} {fileCount === 1 ? m.dateiEinzahl : m.dateiMehrzahl}
                                            {subCount > 0
                                                ? ` · ${subCount} ${subCount === 1 ? m.ordnerEinzahl : m.ordnerMehrzahl}`
                                                : ''}
                                        </span>
                                    </button>
                                </li>
                            )
                        })}
                    </ul>
                ) : null}
            </section>

            {hasMoreAssets ? (
                <div className={style({display: 'flex', justifyContent: 'center'})}>
                    <Button
                        disabled={isBusy}
                        onClick={() => void loadMoreAssets()}
                        type="button"
                        variant="outline"
                    >
                        {m.weitereDateienLaden}
                    </Button>
                </div>
            ) : null}

            {pendingCount > 0 ? (
                <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, borderRadius: 'xl', backgroundColor: 'neutral-subtle', paddingX: 16, paddingY: 12, font: 'body-sm'})}>
                    <Badge variant="outline">{t(m.pendingBadge, {count: pendingCount})}</Badge>
                    <span className={style({color: 'neutral-subdued'})}>{m.ausstehendeUploadsBestaetigt}</span>
                    <Button
                        disabled={isBusy}
                        onClick={() => void handleBulkDeletePending()}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {m.alleAusstehendenEntfernen}
                    </Button>
                </div>
            ) : null}

            {errorMessage !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{errorMessage}</AlertDescription>
                    {failedUpload !== null ? (
                        <Button
                            className={style({marginTop: 12})}
                            disabled={isBusy}
                            onClick={() => void uploadFile(failedUpload.file)}
                            type="button"
                            variant="outline"
                        >
                            {m.uploadErneutVersuchen}
                        </Button>
                    ) : (
                        <Button
                            className={style({marginTop: 12})}
                            onClick={() => setReloadToken((value) => value + 1)}
                            type="button"
                            variant="outline"
                        >
                            {dict.common.retry}
                        </Button>
                    )}
                </Alert>
            ) : null}
            {statusMessage !== null ? (
                <Alert role="status">
                    <AlertDescription>{statusMessage}</AlertDescription>
                </Alert>
            ) : null}

            {assets.length === 0 && folders.length === 0 ? (
                <EmptyState
                    title={m.keineMedien}
                    description={m.ladeErsteDateiHochSpaeterFolgen}
                    action={uploadButton}
                />
            ) : visibleChildFolders.length === 0 &&
              visibleAssets.length === 0 &&
              !hasActiveFilters ? (
                <EmptyState
                    title={m.ordnerLeer}
                    description={
                        folderView === null
                            ? m.ladeDateienHochLegeOrdnerOrdnung
                            : t(m.enthaeltKeineDateienLadeDirektHierher, {'currentFolderName': currentFolderName})
                    }
                    action={uploadButton}
                />
            ) : visibleAssets.length === 0 ? (
                <EmptyState
                    title={m.keineMedienDiesenFilter}
                    description={m.passeTypStatusAuswahlUnverknuepfteDateien}
                    action={
                        <Button onClick={resetFilters} type="button" variant="outline">
                            {dict.manage.resetFilters}
                        </Button>
                    }
                />
            ) : (
                <EntityListSection
                    allSelected={allSelected}
                    bulkActions={
                        selectedCount > 0 ? (
                            <span className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                                <Button
                                    disabled={isBusy}
                                    onClick={() => {
                                        const selected = visibleAssets.filter((asset) =>
                                            selectedIds.has(asset.id),
                                        )
                                        setFolderDialogError(null)
                                        setMoveState({
                                            assets: selected,
                                            title: t(m.dateiEnVerschieben, {'selected.length': selected.length}),
                                        })
                                    }}
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                >
                                    {m.auswahlVerschieben}
                                </Button>
                                <Button
                                    disabled={isBusy}
                                    onClick={() => void handleBulkDeleteSelected()}
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                >
                                    {isBusy ? dict.common.deleting : t(m.loeschen, {selectedCount})}
                                </Button>
                            </span>
                        ) : null
                    }
                    disabled={isBusy}
                    gridColumns={3}
                    items={mediaItems}
                    onToggleSelectAll={toggleSelectAll}
                    onToggleSelection={toggleSelection}
                    onViewModeChange={setViewMode}
                    selectAllLabel={m.alleMedienAuswaehlen}
                    selectedIds={selectedIds}
                    selectable
                    viewMode={viewMode}
                />
            )}
            {folderDialog !== null ? (
                <MediaFolderDialog
                    errorMessage={folderDialogError}
                    folder={folderDialog.mode === 'rename' ? folderDialog.folder : null}
                    folders={folders}
                    initialParentId={folderView}
                    isSaving={isBusy}
                    mode={folderDialog.mode}
                    onOpenChange={(open) => {
                        if (!open) {
                            setFolderDialog(null)
                        }
                    }}
                    onSubmit={(name, parentId) => {
                        void handleFolderSubmit(name, parentId)
                    }}
                    open
                />
            ) : null}
            {moveState !== null || moveFolderState !== null ? (
                <MediaMoveDialog
                    description={
                        moveFolderState !== null
                            ? t(m.samtInhaltAnderenOrdnerLegen, {'moveFolderState.name': moveFolderState.name})
                            : moveState !== null
                              ? moveState.title
                              : ''
                    }
                    errorMessage={folderDialogError}
                    excludeFolderIds={moveExcludeFolderIds}
                    folders={folders}
                    initialParentId={folderView}
                    isSaving={isBusy}
                    onOpenChange={(open) => {
                        if (!open) {
                            setMoveState(null)
                            setMoveFolderState(null)
                        }
                    }}
                    onSubmit={(targetId) => {
                        void handleMoveSubmit(targetId)
                    }}
                    open
                    title={moveFolderState !== null ? m.ordnerVerschieben : m.dateienVerschieben}
                />
            ) : null}
            <MediaFolderDeleteDialog
                assets={assets}
                errorMessage={folderDialogError}
                folder={deleteFolderTarget}
                folders={folders}
                isSaving={isBusy}
                onConfirm={(mode) => {
                    void handleDeleteFolder(mode)
                }}
                onOpenChange={(open) => {
                    if (!open) {
                        setDeleteFolderTarget(null)
                    }
                }}
                open={deleteFolderTarget !== null}
            />
            <MediaAssetRenameDialog
                asset={renameAssetTarget}
                errorMessage={renameAssetError}
                isSaving={isBusy}
                onOpenChange={(open) => {
                    if (!open) {
                        setRenameAssetTarget(null)
                        setRenameAssetError(null)
                    }
                }}
                onSubmit={(filename) => {
                    void handleRenameAsset(filename)
                }}
                open={renameAssetTarget !== null}
            />
            <MediaAssetDetailPanel
                asset={detailAsset}
                onOpenChange={(open) => {
                    if (!open) {
                        setDetailAsset(null)
                    }
                }}
                open={detailAsset !== null}
            />
        </PageStack>
    )
}
