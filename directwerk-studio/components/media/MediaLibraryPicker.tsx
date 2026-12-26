'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {createPortal} from 'react-dom'

import {Button} from '@directwerk/ui/components/button'
import {Input} from '@directwerk/ui/components/input'
import ChevronDown from '@react-spectrum/s2/icons/ChevronDown'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {AUTH_REQUIRED} from '@directwerk/api/constants'
import {isPubliclySelectable, isReadyAsset} from '@directwerk/api/media/readiness'
import {listAllMedia} from '@/lib/api/listAllMedia'
import {listMediaFolders} from '@/lib/api/mediaApi'
import type {AssetType, MediaAsset, MediaFolder} from '@directwerk/api/types'
import {t} from '@/lib/i18n/dictionary'
import {assetLabel, filterAssetsByQuery} from '@/lib/media/assetSearch'
import {buildFolderTree, flattenFolderTree} from '@/lib/media/folders'
import {assetTypeLabel} from '@/lib/subscription/displayLabels'

interface MediaLibraryPickerProps {
    assetType: AssetType
    label: string
    selectedId: number | null
    /**
     * #553: covers and heroes are public-facing, so a PRIVATE asset can never render there —
     * the server only builds a public CDN URL for PUBLIC assets. Pickers that embed the asset
     * in a public page must set this; AUDIO/DOCUMENT pickers stay as they are.
     */
    requirePublic?: boolean
    disabled?: boolean
    onSelect: (asset: MediaAsset) => void
    onAuthRequired: () => void
}

interface AssetGroup {
    key: string
    label: string
    assets: MediaAsset[]
}

const FOCUSABLE_SELECTOR =
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

function groupReadyAssets(
    assets: MediaAsset[],
    folders: MediaFolder[],
    rootLabel: string,
    orphanLabelTemplate: string,
): AssetGroup[] {
    const byFolder = new Map<number | null, MediaAsset[]>()
    for (const asset of assets) {
        const folderId = asset.folderId ?? null
        const bucket = byFolder.get(folderId) ?? []
        bucket.push(asset)
        byFolder.set(folderId, bucket)
    }

    const groups: AssetGroup[] = []
    const rootAssets = byFolder.get(null)
    if (rootAssets !== undefined && rootAssets.length > 0) {
        groups.push({key: 'root', label: rootLabel, assets: rootAssets})
        byFolder.delete(null)
    }

    for (const node of flattenFolderTree(buildFolderTree(folders))) {
        const folderAssets = byFolder.get(node.folder.id)
        if (folderAssets === undefined || folderAssets.length === 0) {
            continue
        }
        groups.push({
            key: String(node.folder.id),
            label: `${'— '.repeat(Math.max(0, node.depth - 1))}${node.folder.name}`,
            assets: folderAssets,
        })
        byFolder.delete(node.folder.id)
    }

    for (const [folderId, folderAssets] of byFolder) {
        if (folderId === null || folderAssets.length === 0) {
            continue
        }
        groups.push({
            key: `orphan-${folderId}`,
            label: t(orphanLabelTemplate, {folderId}),
            assets: folderAssets,
        })
    }

    return groups
}

export default function MediaLibraryPicker({
    assetType,
    label,
    selectedId,
    requirePublic = false,
    disabled = false,
    onSelect,
    onAuthRequired,
}: MediaLibraryPickerProps): React.JSX.Element {
    const dict = useDictionary()
    const [assets, setAssets] = useState<MediaAsset[]>([])
    const [folders, setFolders] = useState<MediaFolder[]>([])
    const [isLoading, setIsLoading] = useState(false)
    const [hasLoaded, setHasLoaded] = useState(false)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [reloadToken, setReloadToken] = useState(0)
    const [open, setOpen] = useState(false)
    const [query, setQuery] = useState('')
    const helpId = useId()
    const searchId = useId()
    const listboxId = useId()
    const rootRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    const [panelStyle, setPanelStyle] = useState<{
        top: number
        left: number
        width: number
    } | null>(null)

    useEffect(() => {
        setAssets([])
        setFolders([])
        setHasLoaded(false)
        setErrorMessage(null)
    }, [assetType, requirePublic])

    useEffect(() => {
        if (!open) {
            return
        }
        let active = true
        setIsLoading(true)
        setErrorMessage(null)

        async function load(): Promise<void> {
            try {
                const loadedFoldersPromise = listMediaFolders().catch(() => [])
                const loaded = await listAllMedia({assetType})
                const loadedFolders = await loadedFoldersPromise
                if (active) {
                    setAssets(
                        loaded.filter(
                            (item) =>
                                item.assetType === assetType
                                && isReadyAsset(item)
                                && (!requirePublic || isPubliclySelectable(item)),
                        ),
                    )
                    setFolders(loadedFolders)
                    setHasLoaded(true)
                }
            } catch (error) {
                if (!active) {
                    return
                }
                if (error instanceof Error && error.message === AUTH_REQUIRED) {
                    onAuthRequired()
                    return
                }
                setErrorMessage(
                    error instanceof Error
                        ? error.message
                        : dict.media.mediathekKonnteGeladen,
                )
                setOpen(false)
                triggerRef.current?.focus()
            } finally {
                if (active) {
                    setIsLoading(false)
                }
            }
        }

        void load()

        return () => {
            active = false
        }
    }, [open, assetType, dict.media.mediathekKonnteGeladen, onAuthRequired, requirePublic, reloadToken])

    useLayoutEffect(() => {
        if (!open) {
            setPanelStyle(null)
            return
        }

        function updatePanelPosition(): void {
            const trigger = triggerRef.current
            if (trigger === null) {
                return
            }
            const rect = trigger.getBoundingClientRect()
            setPanelStyle({
                top: rect.bottom + 4,
                left: rect.left,
                width: rect.width,
            })
        }

        updatePanelPosition()
        window.addEventListener('resize', updatePanelPosition)
        window.addEventListener('scroll', updatePanelPosition, true)
        return () => {
            window.removeEventListener('resize', updatePanelPosition)
            window.removeEventListener('scroll', updatePanelPosition, true)
        }
    }, [open])

    useEffect(() => {
        if (!open) {
            return
        }

        function onPointerDown(event: MouseEvent): void {
            const target = event.target as Node
            if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) {
                return
            }
            setOpen(false)
            if (target instanceof Element && target.closest(FOCUSABLE_SELECTOR) !== null) {
                return
            }
            event.preventDefault()
            triggerRef.current?.focus()
        }

        function onKeyDown(event: KeyboardEvent): void {
            if (event.key === 'Escape') {
                setOpen(false)
                triggerRef.current?.focus()
            }
        }

        document.addEventListener('mousedown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        return () => {
            document.removeEventListener('mousedown', onPointerDown)
            document.removeEventListener('keydown', onKeyDown)
        }
    }, [open])

    useEffect(() => {
        if (!open) {
            setQuery('')
        }
    }, [open])

    useEffect(() => {
        if (disabled) {
            setOpen(false)
        }
    }, [disabled])

    const filteredAssets = useMemo(
        () => filterAssetsByQuery(assets, query),
        [assets, query],
    )

    const groups = useMemo(
        () => groupReadyAssets(
            filteredAssets,
            folders,
            dict.media.bibliothekObersteEbene,
            dict.media.ordnerTitel,
        ),
        [
            dict.media.bibliothekObersteEbene,
            dict.media.ordnerTitel,
            filteredAssets,
            folders,
        ],
    )

    const selectedAsset = useMemo(
        () => assets.find((asset) => asset.id === selectedId) ?? null,
        [assets, selectedId],
    )

    const triggerLabel =
        selectedAsset !== null
            ? assetLabel(selectedAsset)
            : selectedId !== null
              ? `Asset ${selectedId}`
              : !hasLoaded || assets.length > 0
                ? dict.media.mediathekWaehlen
                : dict.media.keinePassendenMedien

    const controlsDisabled = disabled || (!open && hasLoaded && !isLoading && assets.length === 0)

    function onPanelKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
            return
        }
        const options = Array.from(
            panelRef.current?.querySelectorAll<HTMLButtonElement>(
                '[role="option"]:not(:disabled)',
            ) ?? [],
        )
        if (options.length === 0) {
            return
        }
        event.preventDefault()
        const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement)
        const nextIndex =
            currentIndex === -1
                ? event.key === 'ArrowDown'
                    ? 0
                    : options.length - 1
                : event.key === 'ArrowDown'
                  ? Math.min(currentIndex + 1, options.length - 1)
                  : Math.max(currentIndex - 1, 0)
        options[nextIndex].focus()
    }

    return (
        <div className={style({display: 'grid', gap: 8})}>
            <div className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                <span id={`${helpId}-label`}>{label}</span>
                <div className={style({position: 'relative'})} ref={rootRef}>
                    <Button
                        ref={triggerRef}
                        aria-controls={listboxId}
                        aria-describedby={`${helpId}-help`}
                        aria-expanded={open}
                        aria-haspopup="listbox"
                        aria-label={label}
                        className={style({width: 'full', justifyContent: 'space-between', fontWeight: 'normal'})}
                        disabled={controlsDisabled}
                        id={`${helpId}-select`}
                        onClick={() => setOpen((value) => !value)}
                        type="button"
                        variant="outline"
                    >
                        <span className={style({truncate: true})}>{triggerLabel}</span>
                        <ChevronDown aria-hidden="true" />
                    </Button>
                    {open && panelStyle !== null
                        ? createPortal(
                              <div
                                  ref={panelRef}
                                  className={style({position: 'fixed', zIndex: 50, display: 'grid', gap: 8, borderRadius: 'lg', backgroundColor: 'layer-2', padding: 8, color: 'neutral', boxShadow: 'elevated'})}
                                  onKeyDown={onPanelKeyDown}
                                  role="presentation"
                                  style={{
                                      top: panelStyle.top,
                                      left: panelStyle.left,
                                      width: panelStyle.width,
                                  }}
                              >
                                  {isLoading ? (
                                      <p className={style({paddingX: 4, paddingY: 8, fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">
                                          {dict.media.mediathekGeladen}
                                      </p>
                                  ) : (
                                      <>
                                          <label className={style({display: 'grid', gap: 4, fontSize: 'body-sm', fontWeight: 'medium'})} htmlFor={searchId}>
                                              <span className="sr-only">{dict.media.mediathekDurchsuchen}</span>
                                              <Input
                                                  autoFocus
                                                  id={searchId}
                                                  onChange={(event) => setQuery(event.target.value)}
                                                  placeholder={dict.media.dateinameSuchen}
                                                  type="search"
                                                  value={query}
                                              />
                                          </label>
                                          {groups.length === 0 ? (
                                              <p className={style({paddingX: 4, paddingY: 8, fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">
                                                  {dict.media.diesenFilterGibtKeineTreffer}
                                              </p>
                                          ) : (
                                              <ul
                                                  aria-label={label}
                                                  className={style({display: 'grid', maxHeight: 256, gap: 8, overflowY: 'auto', paddingEnd: 4})}
                                                  id={listboxId}
                                                  role="listbox"
                                              >
                                                  {groups.map((group) => (
                                                      <li key={group.key}>
                                                          <p className={style({paddingX: 4, paddingY: 4, fontSize: 'ui-xs', fontWeight: 'medium', color: 'neutral-subdued'})}>
                                                              {group.label}
                                                          </p>
                                                          <ul className={style({display: 'grid', gap: 2})} role="group" aria-label={group.label}>
                                                              {group.assets.map((asset) => {
                                                                  const isSelected = asset.id === selectedId
                                                                  return (
                                                                      <li key={asset.id} role="presentation">
                                                                          <button
                                                                              aria-selected={isSelected}
                                                                              className={style({display: 'flex', width: 'full', alignItems: 'center', borderRadius: 'default', paddingX: 4, paddingY: 4, textAlign: 'start', fontSize: 'body-sm'})}
                                                                              disabled={disabled || isSelected}
                                                                              onClick={() => {
                                                                                  onSelect(asset)
                                                                                  setOpen(false)
                                                                                  triggerRef.current?.focus()
                                                                              }}
                                                                              role="option"
                                                                              type="button"
                                                                          >
                                                                              <span className={style({truncate: true})}>
                                                                                  {assetLabel(asset)}
                                                                              </span>
                                                                          </button>
                                                                      </li>
                                                                  )
                                                              })}
                                                          </ul>
                                                      </li>
                                                  ))}
                                              </ul>
                                          )}
                                      </>
                                  )}
                              </div>,
                              document.body,
                          )
                        : null}
                </div>
                {errorMessage !== null ? (
                    <div className={style({display: 'grid', gap: 4})}>
                        <p className={style({fontSize: 'body-sm', color: 'negative'})} role="alert">
                            {errorMessage}
                        </p>
                        <button
                            className={style({justifySelf: 'start', fontSize: 'body-sm', fontWeight: 'medium', color: 'accent'})}
                            disabled={disabled}
                            onClick={() => {
                                setOpen(true)
                                setReloadToken((value) => value + 1)
                            }}
                            type="button"
                        >
                            {dict.common.retry}
                        </button>
                    </div>
                ) : null}
            </div>
            <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id={`${helpId}-help`}>
                {t(dict.media.nurBereiteDateien, {
                    assetType: assetTypeLabel(assetType, dict.common.labels),
                })}
                {hasLoaded && assets.length === 0 && !isLoading
                    ? ` ${dict.media.ladeZuerstPassendeDateiMediathekHoch}`
                    : hasLoaded
                      ? ` ${t(dict.media.verfuegbar, {'assets.length': assets.length})}`
                      : ''}
            </p>
        </div>
    )
}
