'use client'

import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ElementType, ReactNode} from 'react'

import {Card, CardContent, CardFooter, CardHeader, CardTitle} from '#components/card'
import {Checkbox} from '#components/checkbox'
import ListPanel, {ListPanelRow} from '#components/list-panel'
import type {ViewMode} from '#components/view-mode-toggle'

import type {EntityListItemId} from '#hooks/use-entity-list-selection'

export interface EntityListViewItem<TId extends EntityListItemId = EntityListItemId> {
    id: TId
    title: ReactNode
    selectionLabel?: string
    selectionDisabled?: boolean
    description?: ReactNode
    descriptions?: ReactNode[]
    trailing?: ReactNode
    href?: string
    actions?: ReactNode
    extra?: ReactNode
    leading?: ReactNode
}

const grid = style({
    display: 'grid',
    gridTemplateColumns: {default: '1fr', sm: 'repeat(2, 1fr)', xl: 'repeat(3, 1fr)'},
    gap: 16,
    padding: 0,
    margin: 0,
    listStyleType: 'none',
})
const gridLg3 = style({
    display: 'grid',
    gridTemplateColumns: {default: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)'},
    gap: 16,
    padding: 0,
    margin: 0,
    listStyleType: 'none',
})
const listTitle = style({fontWeight: 'medium'})
const muted = style({font: 'body-sm', color: 'neutral-subdued'})
const rowContent = style({display: 'flex', gap: 12, alignItems: 'start', flexGrow: 1, minWidth: 0})
const rowSide = style({display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', flexShrink: 0})
const gridHeader = style({display: 'flex', gap: 12, alignItems: 'start'})
const gridCard = style({height: 'full'})
const gridCardSelected = style({
    height: 'full',
    outlineWidth: 2,
    outlineStyle: 'solid',
    outlineColor: 'accent-900',
    outlineOffset: -2,
})
const selectedRow = style({
    backgroundColor: 'accent-subtle',
    outlineWidth: 2,
    outlineStyle: 'solid',
    outlineColor: 'accent-900',
    outlineOffset: -2,
})

function itemSelectionLabel<TId extends EntityListItemId>(item: EntityListViewItem<TId>): string {
    return (
        item.selectionLabel ??
        (typeof item.title === 'string' ? item.title : `Eintrag ${String(item.id)}`)
    )
}

function SelectionCheckbox<TId extends EntityListItemId>({
    item,
    checked,
    disabled,
    onToggle,
}: {
    item: EntityListViewItem<TId>
    checked: boolean
    disabled: boolean
    onToggle: () => void
    className?: string
}) {
    const label = itemSelectionLabel(item)
    return (
        <Checkbox
            aria-label={`„${label}“ auswählen`}
            checked={checked}
            disabled={disabled}
            onCheckedChange={(next) => {
                if (next !== checked) {
                    onToggle()
                }
            }}
        />
    )
}

function EntityListTitle({
    title,
    href,
    linkComponent: LinkComponent = 'a',
}: {
    title: ReactNode
    href?: string
    className?: string
    linkComponent?: EntityListLinkComponent
}) {
    if (href !== undefined) {
        return (
            <LinkComponent className={listTitle} href={href}>
                {title}
            </LinkComponent>
        )
    }
    if (typeof title === 'string') {
        return <p className={style({fontWeight: 'medium'})}>{title}</p>
    }
    return <div>{title}</div>
}

function EntityListDescriptions({
    description,
    descriptions = [],
}: {
    description?: ReactNode
    descriptions?: ReactNode[]
}) {
    const lines = description !== undefined ? [description, ...descriptions] : descriptions
    if (lines.length === 0) {
        return null
    }
    return (
        <>
            {lines.map((line, index) => (
                <div className={muted} key={index}>
                    {line}
                </div>
            ))}
        </>
    )
}

interface EntityListViewBaseProps<TId extends EntityListItemId> {
    items: EntityListViewItem<TId>[]
    viewMode: ViewMode
    ariaLabel?: string
    gridColumns?: 2 | 3
    linkComponent?: EntityListLinkComponent
    disabled?: boolean
}

interface SelectableEntityListViewProps<TId extends EntityListItemId> {
    selectable: true
    selectedIds: ReadonlySet<TId>
    onToggleSelection: (id: TId) => void
}

interface StaticEntityListViewProps {
    selectable?: false
    selectedIds?: never
    onToggleSelection?: never
}

export type EntityListViewProps<TId extends EntityListItemId> = EntityListViewBaseProps<TId> &
    (SelectableEntityListViewProps<TId> | StaticEntityListViewProps)

export type EntityListLinkComponent = ElementType<{
    href: string
    className?: string
    children?: ReactNode
}>

export function EntityListView<TId extends EntityListItemId>({
    items,
    viewMode,
    selectable = false,
    selectedIds,
    onToggleSelection,
    ariaLabel,
    gridColumns = 2,
    linkComponent,
    disabled = false,
}: EntityListViewProps<TId>): React.JSX.Element | null {
    const isSelectable =
        selectable && selectedIds !== undefined && onToggleSelection !== undefined

    if (items.length === 0) {
        return null
    }

    if (viewMode === 'grid') {
        return (
            <ul aria-label={ariaLabel} className={gridColumns === 3 ? gridLg3 : grid}>
                {items.map((item) => {
                    const isSelected = selectedIds?.has(item.id) ?? false
                    return (
                        <li key={`${typeof item.id}:${String(item.id)}`}>
                            <Card
                                className={isSelected ? gridCardSelected : gridCard}
                                size="sm"
                            >
                                <CardHeader className={gridHeader}>
                                    {isSelectable ? (
                                        <SelectionCheckbox
                                            checked={isSelected}
                                            disabled={disabled || item.selectionDisabled === true}
                                            item={item}
                                            onToggle={() => onToggleSelection(item.id)}
                                        />
                                    ) : null}
                                    <CardTitle>
                                        <EntityListTitle
                                            href={item.href}
                                            linkComponent={linkComponent}
                                            title={item.title}
                                        />
                                    </CardTitle>
                                    {item.trailing !== undefined ? (
                                        <div className={style({flexShrink: 0})}>{item.trailing}</div>
                                    ) : null}
                                </CardHeader>
                                {item.leading !== undefined ||
                                item.description !== undefined ||
                                item.descriptions !== undefined ||
                                item.extra !== undefined ? (
                                    <CardContent>
                                        {item.leading}
                                        <EntityListDescriptions
                                            description={item.description}
                                            descriptions={item.descriptions}
                                        />
                                        {item.extra}
                                    </CardContent>
                                ) : null}
                                {item.actions !== undefined ? (
                                    <CardFooter className={style({flexWrap: 'wrap'})}>
                                        {item.actions}
                                    </CardFooter>
                                ) : null}
                            </Card>
                        </li>
                    )
                })}
            </ul>
        )
    }

    return (
        <ListPanel aria-label={ariaLabel}>
            {items.map((item) => {
                const isSelected = selectedIds?.has(item.id) ?? false
                return (
                    <ListPanelRow
                        className={isSelected ? selectedRow : undefined}
                        key={`${typeof item.id}:${String(item.id)}`}
                    >
                        <div className={rowContent}>
                            {isSelectable ? (
                                <SelectionCheckbox
                                    checked={isSelected}
                                    disabled={disabled || item.selectionDisabled === true}
                                    item={item}
                                    onToggle={() => onToggleSelection(item.id)}
                                />
                            ) : null}
                            {item.leading !== undefined ? (
                                <div className={style({flexShrink: 0})}>{item.leading}</div>
                            ) : null}
                            <div className={style({minWidth: 0, flexGrow: 1})}>
                                <EntityListTitle
                                    href={item.href}
                                    linkComponent={linkComponent}
                                    title={item.title}
                                />
                                <EntityListDescriptions
                                    description={item.description}
                                    descriptions={item.descriptions}
                                />
                                {item.extra !== undefined ? (
                                    <div className={style({marginTop: 12})}>{item.extra}</div>
                                ) : null}
                            </div>
                        </div>
                        {item.trailing !== undefined || item.actions !== undefined ? (
                            <div className={rowSide}>
                                {item.trailing}
                                {item.actions}
                            </div>
                        ) : null}
                    </ListPanelRow>
                )
            })}
        </ListPanel>
    )
}
