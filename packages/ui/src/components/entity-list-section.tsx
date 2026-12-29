'use client'

import type {ReactNode} from 'react'

import {EntityListToolbar, type EntityListToolbarProps} from '#components/entity-list-toolbar'
import {EntityListView, type EntityListViewProps} from '#components/entity-list-view'
import type {ViewMode} from '#components/view-mode-toggle'
import type {EntityListItemId} from '#hooks/use-entity-list-selection'

type ViewToggleProps =
    | {
          onViewModeChange: (mode: ViewMode) => void
          showViewToggle?: true
          viewToggleLabel?: string
          viewListLabel?: string
          viewGridLabel?: string
      }
    | {
          onViewModeChange?: never
          showViewToggle: false
          viewToggleLabel?: never
          viewListLabel?: never
          viewGridLabel?: never
      }

type SelectionProps =
    | {
          selectable: true
          allSelected: boolean
          onToggleSelectAll: () => void
          selectAllLabel: string
          bulkActions?: ReactNode
          showSelection?: boolean
      }
    | {
          selectable?: false
          allSelected?: never
          onToggleSelectAll?: never
          selectAllLabel?: never
          bulkActions?: never
          showSelection?: false
      }

export type EntityListSectionProps<TId extends EntityListItemId> = EntityListViewProps<TId> &
    SelectionProps &
    ViewToggleProps

export function EntityListSection<TId extends EntityListItemId>(
    props: EntityListSectionProps<TId>,
): React.JSX.Element {
    const {
        allSelected,
        onToggleSelectAll,
        selectAllLabel,
        bulkActions,
        showSelection = true,
        onViewModeChange,
        showViewToggle = true,
        viewToggleLabel,
        viewListLabel,
        viewGridLabel,
        ...viewProps
    } = props
    const selectionVisible = props.selectable === true && showSelection
    const hasToolbar = props.items.length > 0 && (showViewToggle || selectionVisible)
    const toolbarProps = {
        disabled: props.disabled,
        viewMode: props.viewMode,
        onViewModeChange,
        showViewToggle,
        viewToggleLabel,
        viewListLabel,
        viewGridLabel,
        ...(selectionVisible
            ? {allSelected, onToggleSelectAll, selectAllLabel, bulkActions, selectedCount: props.selectedIds.size}
            : {showSelection: false}),
    } as EntityListToolbarProps

    return (
        <>
            {hasToolbar ? <EntityListToolbar {...toolbarProps} /> : null}
            <EntityListView {...(viewProps as EntityListViewProps<TId>)} />
        </>
    )
}
