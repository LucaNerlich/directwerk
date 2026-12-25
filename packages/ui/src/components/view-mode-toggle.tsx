'use client'

import {Text, ToggleButton, ToggleButtonGroup} from '@react-spectrum/s2/ToggleButtonGroup'
import ViewGrid from '@react-spectrum/s2/icons/ViewGrid'
import ViewList from '@react-spectrum/s2/icons/ViewList'

export type ViewMode = 'list' | 'grid'

export function ViewModeToggle({
    value,
    onValueChange,
    disabled = false,
    label = 'Ansicht wechseln',
    listLabel = 'Liste',
    gridLabel = 'Raster',
}: {
    value: ViewMode
    onValueChange: (mode: ViewMode) => void
    disabled?: boolean
    className?: string
    label?: string
    listLabel?: string
    gridLabel?: string
}): React.JSX.Element {
    return (
        <ToggleButtonGroup
            aria-label={label}
            density="compact"
            disallowEmptySelection
            isDisabled={disabled}
            onSelectionChange={(keys) => {
                const next = [...keys].find((key) => key !== value) ?? value
                if ((next === 'list' || next === 'grid') && next !== value) {
                    onValueChange(next)
                }
            }}
            selectedKeys={new Set([value])}
            selectionMode="multiple"
        >
            <ToggleButton aria-label={listLabel} id="list">
                <ViewList />
                <Text>{listLabel}</Text>
            </ToggleButton>
            <ToggleButton aria-label={gridLabel} id="grid">
                <ViewGrid />
                <Text>{gridLabel}</Text>
            </ToggleButton>
        </ToggleButtonGroup>
    )
}
