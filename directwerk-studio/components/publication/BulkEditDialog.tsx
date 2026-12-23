'use client'

import {useEffect, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@directwerk/ui/components/dialog'
import {Input} from '@directwerk/ui/components/input'

import AccessPolicySelect from '@/components/publication/AccessPolicySelect'
import LevelSelect from '@/components/studio/LevelSelect'
import type {AccessPolicy, CategorySummary, FormatSummary} from '@directwerk/api/types'
import {useDictionary} from '@/components/i18n/LocaleProvider'

export type BulkEditOperation =
    | {kind: 'formats', formatIds: number[]}
    | {kind: 'categories', categoryIds: number[]}
    | {kind: 'accessPolicy', accessPolicy: 'FREE', requiredLevelSortOrder: null}
    | {kind: 'accessPolicy', accessPolicy: 'PAID', requiredLevelSortOrder: number}

type BulkEditKind = BulkEditOperation['kind']

interface BulkEditDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    contentLabelPlural: string
    selectedCount: number
    draftCount: number
    formats?: FormatSummary[]
    categories: CategorySummary[]
    categoriesError?: string | null
    busy: boolean
    onApply: (operation: BulkEditOperation) => void
    onRetryCategories?: () => void
}


export default function BulkEditDialog({
    open,
    onOpenChange,
    contentLabelPlural,
    selectedCount,
    draftCount,
    formats,
    categories,
    categoriesError = null,
    busy,
    onApply,
    onRetryCategories,
}: BulkEditDialogProps): React.JSX.Element {
    const dict = useDictionary()
    const [kind, setKind] = useState<BulkEditKind>('accessPolicy')
    const [kindChosen, setKindChosen] = useState(false)
    const [selectedFormatIds, setSelectedFormatIds] = useState<number[]>([])
    const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>([])
    const [accessPolicy, setAccessPolicy] = useState<AccessPolicy>('FREE')
    const [levelSortOrder, setLevelSortOrder] = useState<number | null>(null)

    const formatOptions = formats ?? []
    const hasFormats = formatOptions.length > 0
    const hasCategories = categories.length > 0

    useEffect(() => {
        if (!open) {
            return
        }
        setSelectedFormatIds([])
        setSelectedCategoryIds([])
        setAccessPolicy('FREE')
        setLevelSortOrder(null)
        setKindChosen(false)
        setKind(
            hasFormats ? 'formats' : hasCategories ? 'categories' : 'accessPolicy',
        )
        // Reset only when the dialog opens; option availability is captured at open time.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    // Options can arrive after the dialog opened (e.g. categories are loaded
    // lazily on open). Follow availability until the user picks a kind
    // explicitly, without wiping their selections.
    useEffect(() => {
        if (!open || kindChosen) {
            return
        }
        setKind(
            hasFormats ? 'formats' : hasCategories ? 'categories' : 'accessPolicy',
        )
    }, [hasCategories, hasFormats, kindChosen, open])

    function chooseKind(next: BulkEditKind): void {
        setKindChosen(true)
        setKind(next)
    }

    const applyEnabled =
        draftCount > 0 &&
        (kind === 'formats'
            ? selectedFormatIds.length > 0
            : kind === 'categories'
              ? selectedCategoryIds.length > 0
              : accessPolicy === 'PAID'
                ? levelSortOrder !== null
                : true)

    const toggleFormat = (formatId: number, checked: boolean): void => {
        setSelectedFormatIds((current) =>
            checked ? [...current, formatId] : current.filter((id) => id !== formatId),
        )
    }

    const toggleCategory = (categoryId: number, checked: boolean): void => {
        setSelectedCategoryIds((current) =>
            checked ? [...current, categoryId] : current.filter((id) => id !== categoryId),
        )
    }

    const handleApply = (): void => {
        if (kind === 'formats' && selectedFormatIds.length > 0) {
            onApply({formatIds: selectedFormatIds, kind: 'formats'})
        } else if (kind === 'categories' && selectedCategoryIds.length > 0) {
            onApply({categoryIds: selectedCategoryIds, kind: 'categories'})
        } else if (kind === 'accessPolicy') {
            if (accessPolicy === 'PAID') {
                if (levelSortOrder === null) {
                    return
                }
                onApply({
                    accessPolicy: 'PAID',
                    kind: 'accessPolicy',
                    requiredLevelSortOrder: levelSortOrder,
                })
            } else {
                onApply({
                    accessPolicy: 'FREE',
                    kind: 'accessPolicy',
                    requiredLevelSortOrder: null,
                })
            }
        }
    }

    return (
        <Dialog onOpenChange={onOpenChange} open={open}>
            <DialogContent className="sm:max-w-md" closeLabel={dict.common.close}>
                <DialogHeader>
                    <DialogTitle>{contentLabelPlural} bearbeiten</DialogTitle>
                    <DialogDescription>
                        Es wird immer eine Änderung gleichzeitig auf alle ausgewählten
                        Entwürfe angewendet. Auswahl und Formate werden dabei ersetzt,
                        nicht ergänzt.
                    </DialogDescription>
                </DialogHeader>
                {draftCount < selectedCount ? (
                    <p className="text-sm text-muted-foreground">
                        {draftCount} von {selectedCount} ausgewählten Einträgen sind
                        Entwürfe — veröffentlichte {contentLabelPlural} werden
                        übersprungen.
                    </p>
                ) : null}
                {categoriesError !== null ? (
                    <Alert variant="destructive">
                        <AlertDescription>
                            {categoriesError}{' '}
                            {onRetryCategories !== undefined ? (
                                <Button
                                    onClick={onRetryCategories}
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                >
                                    {dict.common.retry}
                                </Button>
                            ) : null}
                        </AlertDescription>
                    </Alert>
                ) : null}
                <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
                    <legend className="text-sm font-medium">Änderung</legend>
                    {hasFormats ? (
                        <label className="flex items-center gap-2 text-sm">
                            <Input
                                checked={kind === 'formats'}
                                className="size-4 shrink-0"
                                name="bulk-edit-kind"
                                onChange={() => chooseKind('formats')}
                                type="radio"
                            />
                            Formate
                        </label>
                    ) : null}
                    {hasCategories ? (
                        <label className="flex items-center gap-2 text-sm">
                            <Input
                                checked={kind === 'categories'}
                                className="size-4 shrink-0"
                                name="bulk-edit-kind"
                                onChange={() => chooseKind('categories')}
                                type="radio"
                            />
                            Kategorien
                        </label>
                    ) : null}
                    <label className="flex items-center gap-2 text-sm">
                        <Input
                            checked={kind === 'accessPolicy'}
                            className="size-4 shrink-0"
                            name="bulk-edit-kind"
                            onChange={() => chooseKind('accessPolicy')}
                            type="radio"
                        />
                        Zugriff
                    </label>
                </fieldset>
                {kind === 'formats' ? (
                    <div className="grid gap-2">
                        <p className="text-xs text-muted-foreground" id="bulk-edit-formats-hint">
                            Ersetzt die Formate aller ausgewählten Entwürfe durch diese Auswahl.
                        </p>
                        <div aria-describedby="bulk-edit-formats-hint" className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-lg border p-3" role="group" aria-label={dict.publication.formateWaehlen}>
                        {formatOptions.map((format) => (
                            <label className="flex items-center gap-2 text-sm" key={format.id}>
                                <Input
                                    checked={selectedFormatIds.includes(format.id)}
                                    className="size-4 shrink-0"
                                    onChange={(event) =>
                                        toggleFormat(format.id, event.target.checked)
                                    }
                                    type="checkbox"
                                />
                                {format.name}
                            </label>
                        ))}
                        </div>
                    </div>
                ) : null}
                {kind === 'categories' ? (
                    <div className="grid gap-2">
                        <p className="text-xs text-muted-foreground" id="bulk-edit-categories-hint">
                            Ersetzt die Kategorien aller ausgewählten Entwürfe durch diese Auswahl.
                        </p>
                        <div aria-describedby="bulk-edit-categories-hint" aria-label={dict.publication.kategorienWaehlen} className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-lg border p-3" role="group">
                        {categories.map((category) => (
                            <label className="flex items-center gap-2 text-sm" key={category.id}>
                                <Input
                                    checked={selectedCategoryIds.includes(category.id)}
                                    className="size-4 shrink-0"
                                    onChange={(event) =>
                                        toggleCategory(category.id, event.target.checked)
                                    }
                                    type="checkbox"
                                />
                                {category.name}
                            </label>
                        ))}
                        </div>
                    </div>
                ) : null}
                {kind === 'accessPolicy' ? (
                    <div className="grid gap-2">
                        <AccessPolicySelect onChange={setAccessPolicy} value={accessPolicy} />
                        {accessPolicy === 'PAID' ? (
                            <label className="grid gap-2 text-sm font-medium">
                                <span>Mindest-Level</span>
                                <LevelSelect
                                    onChange={setLevelSortOrder}
                                    value={levelSortOrder}
                                />
                                <span className="text-xs font-normal text-muted-foreground">
                                    Ohne Level würde die Datei für die niedrigste Stufe gelten.
                                </span>
                            </label>
                        ) : null}
                    </div>
                ) : null}
                <DialogFooter>
                    <Button
                        disabled={busy}
                        onClick={() => onOpenChange(false)}
                        type="button"
                        variant="outline"
                    >
                        Abbrechen
                    </Button>
                    <Button disabled={busy || !applyEnabled} onClick={handleApply} type="button">
                        {busy ? 'Wird angewendet…' : 'Anwenden'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
