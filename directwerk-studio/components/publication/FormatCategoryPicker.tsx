'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'

import {Input} from '@directwerk/ui/components/input'

import {isTenantAdminRole} from '@/lib/api/studioHelpers'
import {useOptionalMe} from '@/lib/auth/MeProvider'

import type {CategorySummary, FormatSummary} from '@directwerk/api/types'

interface FormatCategoryPickerProps {
    formats?: FormatSummary[]
    categories: CategorySummary[]
    selectedFormatIds: Set<number>
    selectedCategoryIds: Set<number>
    onFormatChange?: (ids: Set<number>) => void
    onCategoryChange: (ids: Set<number>) => void
    disabled?: boolean
}

/**
 * Provides controls for selecting podcast formats and categories.
 *
 * @param formats - Available podcast formats; the formats section is omitted when unavailable.
 * @param categories - Available podcast categories.
 * @param selectedFormatIds - IDs of the currently selected formats.
 * @param selectedCategoryIds - IDs of the currently selected categories.
 * @param onFormatChange - Called with the updated format selection.
 * @param onCategoryChange - Called with the updated category selection.
 * @param disabled - Whether all selection controls are disabled.
 */
export default function FormatCategoryPicker({
    formats,
    categories,
    selectedFormatIds,
    selectedCategoryIds,
    onFormatChange,
    onCategoryChange,
    disabled = false,
}: FormatCategoryPickerProps): React.JSX.Element {
    const showFormats = formats !== undefined && onFormatChange !== undefined
    const me = useOptionalMe()
    const isTenantAdmin = me !== null && isTenantAdminRole(me.roles)

    return (
        <div className={style({display: 'grid', gap: 16})}>
            {showFormats ? (
                <fieldset className={style({margin: 0, display: 'grid', gap: 8, borderWidth: 0, padding: 0})} disabled={disabled}>
                    <legend className={style({fontSize: 'body-sm', fontWeight: 'bold'})}>Formate</legend>
                    <p className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                        Mehrfachauswahl möglich. Formate erscheinen in der Folgenliste
                        und in Feeds.
                    </p>
                    {formats.length === 0 ? (
                        <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                            Keine Formate angelegt.{' '}
                            {isTenantAdmin ? (
                                <LocaleLink href="/podcast/formats/new">Formate einrichten</LocaleLink>
                            ) : null}
                        </p>
                    ) : (
                        formats.map((format) => (
                            <label key={format.id} className={style({display: 'flex', alignItems: 'center', gap: 8, fontSize: 'body-sm'})}>
                                <Input
                                    checked={selectedFormatIds.has(format.id)}
                                    className={style({size: 16, flexShrink: 0})}
                                    disabled={disabled}
                                    onChange={(event) => {
                                        const next = new Set(selectedFormatIds)
                                        if (event.target.checked) {
                                            next.add(format.id)
                                        } else {
                                            next.delete(format.id)
                                        }
                                        onFormatChange(next)
                                    }}
                                    type="checkbox"
                                />
                                <span>{format.name}</span>
                            </label>
                        ))
                    )}
                </fieldset>
            ) : null}
            <fieldset className={style({margin: 0, display: 'grid', gap: 8, borderWidth: 0, padding: 0})} disabled={disabled}>
                <legend className={style({fontSize: 'body-sm', fontWeight: 'bold'})}>Kategorien</legend>
                <p className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                    Mehrfachauswahl möglich. Kategorien strukturieren Website und
                    Feeds.
                </p>
                {categories.length === 0 ? (
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                        Keine Kategorien angelegt.{' '}
                        {isTenantAdmin ? (
                            <LocaleLink href="/manage/categories/new">Kategorie anlegen</LocaleLink>
                        ) : null}
                    </p>
                ) : (
                    categories.map((category) => (
                        <label key={category.id} className={style({display: 'flex', alignItems: 'center', gap: 8, fontSize: 'body-sm'})}>
                            <Input
                                checked={selectedCategoryIds.has(category.id)}
                                className={style({size: 16, flexShrink: 0})}
                                disabled={disabled}
                                onChange={(event) => {
                                    const next = new Set(selectedCategoryIds)
                                    if (event.target.checked) {
                                        next.add(category.id)
                                    } else {
                                        next.delete(category.id)
                                    }
                                    onCategoryChange(next)
                                }}
                                type="checkbox"
                            />
                            <span>{category.name}</span>
                        </label>
                    ))
                )}
            </fieldset>
        </div>
    )
}
