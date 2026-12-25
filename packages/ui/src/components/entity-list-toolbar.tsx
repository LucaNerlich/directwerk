'use client'

import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ReactNode} from 'react'

import {Checkbox} from '#components/checkbox'
import {Label} from '#components/label'
import {ViewModeToggle, type ViewMode} from '#components/view-mode-toggle'

const toolbar = style({
    display: 'flex',
    flexDirection: {default: 'column', sm: 'row'},
    alignItems: {default: 'start', sm: 'center'},
    justifyContent: 'space-between',
    gap: 12,
    padding: 16,
    borderRadius: 'xl',
    backgroundColor: 'layer-1',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
})
const selection = style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12})

interface EntityListToolbarCommonProps {
    selectionSummaryLabel?: string
    disabled?: boolean
    viewMode?: ViewMode
    onViewModeChange?: (mode: ViewMode) => void
    viewToggleLabel?: string
    viewListLabel?: string
    viewGridLabel?: string
    showViewToggle?: boolean
    className?: string
}

interface EntityListToolbarSelectionProps {
    selectedCount: number
    allSelected: boolean
    selectAllLabel: string
    onToggleSelectAll: () => void
    bulkActions?: ReactNode
    showSelection?: true
}

interface EntityListToolbarWithoutSelectionProps {
    selectedCount?: never
    allSelected?: never
    selectAllLabel?: never
    onToggleSelectAll?: never
    bulkActions?: never
    showSelection: false
}

export type EntityListToolbarProps = EntityListToolbarCommonProps &
    (EntityListToolbarSelectionProps | EntityListToolbarWithoutSelectionProps)

export function EntityListToolbar(props: EntityListToolbarProps): React.JSX.Element | null {
    const {
        selectionSummaryLabel,
        disabled = false,
        viewMode,
        onViewModeChange,
        viewToggleLabel,
        viewListLabel,
        viewGridLabel,
        showViewToggle = true,
        className,
    } = props
    const showSelection = props.showSelection !== false
    if (!showSelection && !showViewToggle) {
        return null
    }
    const selectedCount = showSelection ? props.selectedCount : 0
    const summary = showSelection
        ? selectionSummaryLabel ??
          (selectedCount > 0 ? `${selectedCount} ausgewählt` : props.selectAllLabel)
        : null

    return (
        <div className={toolbar + (className ? ` ${className}` : '')} data-dw-surface="panel">
            {showSelection ? (
                <div className={selection}>
                    <Label>
                        <Checkbox
                            checked={props.allSelected}
                            disabled={disabled}
                            indeterminate={selectedCount > 0 && !props.allSelected}
                            onCheckedChange={(next) => {
                                if (next !== props.allSelected) {
                                    props.onToggleSelectAll()
                                }
                            }}
                        />
                        <span className="sr-only">{props.selectAllLabel}</span>
                        <span aria-hidden="true">{summary}</span>
                    </Label>
                    {selectedCount > 0 && props.bulkActions !== undefined ? props.bulkActions : null}
                </div>
            ) : null}
            {showViewToggle && viewMode !== undefined && onViewModeChange !== undefined ? (
                <ViewModeToggle
                    disabled={disabled}
                    gridLabel={viewGridLabel}
                    label={viewToggleLabel}
                    listLabel={viewListLabel}
                    onValueChange={onViewModeChange}
                    value={viewMode}
                />
            ) : null}
        </div>
    )
}
