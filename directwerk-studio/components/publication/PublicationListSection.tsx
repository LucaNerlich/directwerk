'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import type {ReactNode} from 'react'
import LocaleLink from '@/components/i18n/LocaleLink'
import {useCallback, useEffect, useId, useMemo, useRef, useState} from 'react'

import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import type {EntityListViewItem} from '@directwerk/ui/components/entity-list-view'
import {Input} from '@directwerk/ui/components/input'
import type {ViewMode} from '@directwerk/ui/components/view-mode-toggle'
import {fuzzyFilter} from '@directwerk/ui/lib/fuzzy'

import PublicationStatusBadge from '@/components/publication/PublicationStatusBadge'
import SelectControl from '@/components/studio/SelectControl'
import TagPill from '@/components/publication/TagPill'
import {isBulkPublicationStatus} from '@/lib/publication/publicationBulkEligibility'
import type {PublicationAction, PublicationSort, PublicationStatus} from '@directwerk/api/types'
import {useDictionary} from '@/components/i18n/LocaleProvider'

export interface PublicationListItem {
    id: number
    slug?: string
    title: string
    status: PublicationStatus
    /** State-valid actions from the API; RBAC is applied by the caller. */
    availableActions: PublicationAction[]
    publishedAt: string | null
    meta?: string | null
    formats?: {id: number; name: string}[]
    categories?: {id: number; name: string}[]
    seriesLabel?: string | null
    episodeNumber?: number | null
    /** Public cover URL (episode → format → series fallback); omitted while private. */
    coverImageUrl?: string | null
}

interface PublicationListSectionProps<T extends PublicationListItem> {
    items: T[]
    editorBasePath: string
    contentLabelPlural: string
    selectedIds: ReadonlySet<number>
    viewMode: ViewMode
    publishableCount: number
    unpublishableCount: number
    isBulkBusy: boolean
    busyItemId: number | null
    onViewModeChange: (mode: ViewMode) => void
    onBulkPublish: () => void
    onBulkUnpublish: () => void
    onBulkDelete?: () => void
    onToggleSelection: (id: number) => void
    onPublish: (item: T) => void
    onUnpublish: (item: T) => void
    onCancelSchedule?: (item: T) => void
    onUnarchive?: (item: T) => void
    onDelete?: (item: T) => void
    /**
     * Non-null disables the row's publish action and shows the reason. Publish eligibility is
     * enforced by the bulk action counts and handlers, not by selection.
     */
    publishBlockedReason?: (item: T) => string | null
    onBulkEdit?: () => void
    /** True while older rows exist beyond the loaded page (#733). */
    hasMore?: boolean
    onLoadMore?: () => void
    /** Sort control; hidden when either prop is omitted (e.g. series list). */
    sort?: PublicationSort
    onSortChange?: (sort: PublicationSort) => void
    /** Called on every search change; callers use it to run a server-side search. */
    onSearchChange?: (query: string) => void
}

function formatPublishedAt(value: string | null): string | null {
    if (value === null) {
        return null
    }
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return null
    }
    return date.toLocaleDateString('de-DE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    })
}

function PublicationRowActions<T extends PublicationListItem>({
    item,
    isBusy,
    disabled,
    publishBlockedReason,
    onPublish,
    onUnpublish,
    onCancelSchedule,
    onUnarchive,
    onDelete,
}: {
    item: T
    isBusy: boolean
    disabled: boolean
    publishBlockedReason?: string | null
    onPublish: (item: T) => void
    onUnpublish: (item: T) => void
    onCancelSchedule?: (item: T) => void
    onUnarchive?: (item: T) => void
    onDelete?: (item: T) => void
}): React.JSX.Element {
    const dict = useDictionary()
    const publishBlocked = publishBlockedReason !== undefined && publishBlockedReason !== null
    const can = (action: PublicationAction): boolean => item.availableActions.includes(action)
    return (
        <>
            {/* Scheduled items can publish now, but the row keeps that in the editor to avoid
                two ambiguous "Veröffentlichen" buttons next to "Planung aufheben". */}
            {item.status === 'DRAFT' && can('PUBLISH') ? (
                <>
                    {publishBlocked ? (
                        <span className={style({font: 'ui-xs', color: 'neutral-subdued'})}>{publishBlockedReason}</span>
                    ) : null}
                    <Button
                        disabled={disabled || isBusy || publishBlocked}
                        onClick={() => void onPublish(item)}
                        size="sm"
                        type="button"
                    >
                        {isBusy ? dict.common.publishing : dict.common.publish}
                    </Button>
                </>
            ) : null}
            {can('UNPUBLISH') ? (
                <Button
                    disabled={disabled || isBusy}
                    onClick={() => void onUnpublish(item)}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {isBusy ? dict.common.withdrawing : dict.common.withdraw}
                </Button>
            ) : null}
            {can('CANCEL_SCHEDULE') && onCancelSchedule !== undefined ? (
                <Button
                    disabled={disabled || isBusy}
                    onClick={() => void onCancelSchedule(item)}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {isBusy ? 'Wird abgebrochen…' : 'Planung aufheben'}
                </Button>
            ) : null}
            {can('UNARCHIVE') && onUnarchive !== undefined ? (
                <Button
                    disabled={disabled || isBusy}
                    onClick={() => void onUnarchive(item)}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {isBusy ? 'Wird wiederhergestellt…' : 'Wiederherstellen'}
                </Button>
            ) : null}
            {onDelete !== undefined ? (
                <Button
                    aria-label={`„${item.title}“ löschen`}
                    disabled={disabled || isBusy}
                    onClick={() => onDelete(item)}
                    size="sm"
                    type="button"
                    variant="destructive"
                >
                    {isBusy ? dict.common.deleting : dict.common.delete}
                </Button>
            ) : null}
        </>
    )
}

function toEntityItems<T extends PublicationListItem>({
    items,
    editorBasePath,
    viewMode,
    busyItemId,
    isBulkBusy,
    publishBlockedReason,
    onPublish,
    onUnpublish,
    onCancelSchedule,
    onUnarchive,
    onDelete,
}: Pick<
    PublicationListSectionProps<T>,
    | 'items'
    | 'editorBasePath'
    | 'viewMode'
    | 'busyItemId'
    | 'isBulkBusy'
    | 'publishBlockedReason'
    | 'onPublish'
    | 'onUnpublish'
    | 'onCancelSchedule'
    | 'onUnarchive'
    | 'onDelete'
>): EntityListViewItem<number>[] {
    return items.map((item) => {
        const publishedLabel = formatPublishedAt(item.publishedAt)
        const descriptions: ReactNode[] = []

        const pills = [
            ...(item.formats ?? []).map((format) => (
                <TagPill key={`format-${format.id}`} name={format.name} />
            )),
            ...(item.categories ?? []).map((category) => (
                <TagPill key={`category-${category.id}`} name={category.name} />
            )),
        ]
        if (pills.length > 0) {
            descriptions.push(
                <div className={style({display: 'flex', flexWrap: 'wrap', gap: 4})} key="tags">
                    {pills}
                </div>,
            )
        }

        if (publishedLabel !== null) {
            descriptions.push(`Veröffentlicht am ${publishedLabel}`)
        }

        const metaParts: string[] = []
        if (item.episodeNumber !== undefined && item.episodeNumber !== null) {
            metaParts.push(`#${item.episodeNumber}`)
        }
        if (item.meta !== undefined && item.meta !== null) {
            metaParts.push(item.meta)
        }
        if (item.seriesLabel !== undefined && item.seriesLabel !== null) {
            metaParts.push(item.seriesLabel)
        }
        if (metaParts.length > 0) {
            descriptions.push(<code key="meta">{metaParts.join(' · ')}</code>)
        }

        const blockedReason = publishBlockedReason?.(item) ?? null
        const statusBadge = <PublicationStatusBadge status={item.status} />
        const cover =
            item.coverImageUrl !== undefined && item.coverImageUrl !== null ? (
                <img
                    alt={`Titelbild: ${item.title}`}
                    className={style({height: 64, width: 64, flexShrink: 0, borderRadius: 'default', objectFit: 'cover'})}
                    loading="lazy"
                    src={item.coverImageUrl}
                />
            ) : undefined

        return {
            id: item.id,
            title: item.title,
            href: `${editorBasePath}/${item.id}`,
            descriptions,
            leading: cover,
            // Blocked drafts are still selectable for delete/edit; publish eligibility is
            // enforced by the counts and handlers, not by disabling the checkbox (#1396).
            selectionDisabled: !isBulkPublicationStatus(item.status),
            trailing: viewMode === 'list' ? statusBadge : undefined,
            extra: viewMode === 'grid' ? statusBadge : undefined,
            actions: (
                <PublicationRowActions
                    disabled={isBulkBusy}
                    isBusy={busyItemId === item.id}
                    item={item}
                    publishBlockedReason={blockedReason}
                    onCancelSchedule={onCancelSchedule}
                    onDelete={onDelete}
                    onPublish={onPublish}
                    onUnarchive={onUnarchive}
                    onUnpublish={onUnpublish}
                />
            ),
        }
    })
}

export default function PublicationListSection<T extends PublicationListItem>(
    props: PublicationListSectionProps<T>,
): React.JSX.Element {
    const dict = useDictionary()
    const {
        contentLabelPlural,
        isBulkBusy,
        items,
        onBulkDelete,
        onBulkEdit,
        onBulkPublish,
        onBulkUnpublish,
        onSearchChange,
        onToggleSelection,
        onViewModeChange,
        publishableCount,
        selectedIds,
        unpublishableCount,
        viewMode,
        sort,
        onSortChange,
    } = props

    const searchInputId = useId()
    const sortSelectId = useId()
    const [query, setQuery] = useState('')
    const updateQuery = useCallback(
        (value: string) => {
            setQuery(value)
            onSearchChange?.(value)
        },
        [onSearchChange],
    )
    const clearQuery = useCallback(() => updateQuery(''), [updateQuery])
    const hasQuery = query.trim().length > 0
    const visibleItems = useMemo(
        () =>
            fuzzyFilter(items, query, {
                keys: [
                    'title',
                    'slug',
                    'meta',
                    'seriesLabel',
                    {name: 'formats', getFn: (item) => item.formats?.map((f) => f.name) ?? []},
                    {
                        name: 'categories',
                        getFn: (item) => item.categories?.map((c) => c.name) ?? [],
                    },
                ],
            }),
        [items, query],
    )
    // Select-all is scoped to the rows the search actually shows; the parent owns the
    // selection over the full list (#1416).
    // Selection is status-only, matching the row checkbox: a publish-blocked DRAFT stays
    // selectable for delete/edit, while SCHEDULED/ARCHIVED rows are disabled (#1396, #1416).
    const isSelectionDisabled = useCallback(
        (item: T) => !isBulkPublicationStatus(item.status),
        [],
    )
    const visibleIds = useMemo(
        () =>
            visibleItems
                .filter((item) => !isSelectionDisabled(item))
                .map((item) => item.id),
        [isSelectionDisabled, visibleItems],
    )
    // A query that hides a selected row must not leave it in the bulk targets: deselect
    // rows the new result no longer shows (#1416).
    const previousQuery = useRef(query)
    useEffect(() => {
        if (previousQuery.current === query) {
            return
        }
        previousQuery.current = query
        const visible = new Set(visibleItems.map((item) => item.id))
        for (const id of selectedIds) {
            if (!visible.has(id)) {
                onToggleSelection(id)
            }
        }
    }, [onToggleSelection, query, selectedIds, visibleItems])
    const allVisibleSelected =
        visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id))
    const toggleVisibleSelection = useCallback(() => {
        const select = !allVisibleSelected
        for (const id of visibleIds) {
            if (selectedIds.has(id) !== select) {
                onToggleSelection(id)
            }
        }
    }, [allVisibleSelected, onToggleSelection, selectedIds, visibleIds])
    const entityItems = useMemo(
        () => toEntityItems({...props, items: visibleItems}),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [
            visibleItems,
            props.editorBasePath,
            props.viewMode,
            props.busyItemId,
            props.isBulkBusy,
            props.publishBlockedReason,
            props.onPublish,
            props.onUnpublish,
            props.onCancelSchedule,
            props.onUnarchive,
            props.onDelete,
        ],
    )
    const showSearch = items.length > 1 || hasQuery

    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
            {showSearch ? (
                <div className={style({display: 'grid', gap: 4})}>
                    <label className={style({font: 'body-sm', fontWeight: 'medium'})} htmlFor={searchInputId}>
                        {contentLabelPlural} durchsuchen
                    </label>
                    <div className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 8, alignItems: {sm: 'center'}})}>
                        <Input
                            aria-label={`${contentLabelPlural} durchsuchen`}
                            className={style({maxWidth: {sm: 320}})}
                            id={searchInputId}
                            onChange={(event) => updateQuery(event.target.value)}
                            placeholder={dict.publication.titelSlugKategorieSuchen}
                            type="search"
                            value={query}
                        />
                        {sort !== undefined && onSortChange !== undefined ? (
                            <div className={style({display: 'flex', alignItems: 'center', gap: 8})}>
                                <label
                                    className={style({whiteSpace: 'nowrap', font: 'body-sm', color: 'neutral-subdued'})}
                                    htmlFor={sortSelectId}
                                >
                                    {dict.publication.sortierenNach}
                                </label>
                                <SelectControl
                                    className={style({width: 224})}
                                    id={sortSelectId}
                                    onChange={(event) =>
                                        onSortChange(event.target.value as PublicationSort)
                                    }
                                    value={sort}
                                >
                                    <option value="CREATED">
                                        {dict.publication.zuletztErstellt}
                                    </option>
                                    <option value="PUBLISHED">
                                        {dict.publication.veroeffentlichtNeuesteZuerst}
                                    </option>
                                    <option value="UPDATED">
                                        {dict.publication.zuletztGeaendert}
                                    </option>
                                    <option value="TITLE">{dict.publication.nameAz}</option>
                                </SelectControl>
                            </div>
                        ) : null}
                        {hasQuery ? (
                            <p className={style({font: 'body-sm', color: 'neutral-subdued'})} role="status">
                                {visibleItems.length === 1
                                    ? '1 Treffer'
                                    : `${visibleItems.length} Treffer`}
                                {' · '}
                                <button
                                    className={style({fontWeight: 'medium', color: 'accent'})}
                                    onClick={clearQuery}
                                    type="button"
                                >
                                    Suche zurücksetzen
                                </button>
                            </p>
                        ) : null}
                    </div>
                </div>
            ) : null}
            {visibleItems.length === 0 && hasQuery ? (
                <EmptyState
                    description={dict.publication.passeSuchbegriffSetzeSucheZurueckAlle}
                    title="Keine Treffer"
                    action={
                        <Button
                            onClick={clearQuery}
                            type="button"
                            variant="outline"
                        >
                            Suche zurücksetzen
                        </Button>
                    }
                />
            ) : (
                <EntityListSection
            allSelected={allVisibleSelected}
            bulkActions={
                <>
                    {publishableCount > 0 ? (
                        <Button
                            disabled={isBulkBusy}
                            onClick={() => void onBulkPublish()}
                            size="sm"
                            type="button"
                        >
                            {isBulkBusy
                                ? dict.common.publishing
                                : `${publishableCount} veröffentlichen`}
                        </Button>
                    ) : null}
                    {unpublishableCount > 0 ? (
                        <Button
                            disabled={isBulkBusy}
                            onClick={() => void onBulkUnpublish()}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {isBulkBusy
                                ? dict.common.withdrawing
                                : `${unpublishableCount} zurückziehen`}
                        </Button>
                    ) : null}
                    {onBulkEdit !== undefined && selectedIds.size > 0 ? (
                        <Button
                            disabled={isBulkBusy}
                            onClick={onBulkEdit}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            Bearbeiten…
                        </Button>
                    ) : null}
                    {onBulkDelete !== undefined && selectedIds.size > 0 ? (
                        <Button
                            disabled={isBulkBusy}
                            onClick={onBulkDelete}
                            size="sm"
                            type="button"
                            variant="destructive"
                        >
                            {isBulkBusy
                                ? dict.common.deleting
                                : `${selectedIds.size} löschen`}
                        </Button>
                    ) : null}
                </>
            }
            disabled={isBulkBusy}
            items={entityItems}
            linkComponent={LocaleLink}
            onToggleSelectAll={toggleVisibleSelection}
            onToggleSelection={onToggleSelection}
            onViewModeChange={onViewModeChange}
            selectAllLabel={`Alle ${contentLabelPlural} auswählen`}
            selectedIds={selectedIds}
            selectable
            viewMode={viewMode}
                />
            )}
            {props.hasMore === true && props.onLoadMore !== undefined ? (
                <div className={style({display: 'flex', justifyContent: 'center', paddingTop: 8})}>
                    <Button onClick={props.onLoadMore} type="button" variant="outline">
                        Weitere Einträge laden
                    </Button>
                </div>
            ) : null}
        </div>
    )
}
