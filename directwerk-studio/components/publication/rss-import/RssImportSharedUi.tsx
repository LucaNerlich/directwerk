'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

const stepActive = style({borderRadius: 'pill', backgroundColor: 'accent', paddingX: 8, paddingY: 4, color: 'white'})
const stepInactive = style({borderRadius: 'pill', backgroundColor: 'neutral-subtle', paddingX: 8, paddingY: 4})

import {Button} from '@directwerk/ui/components/button'
import {Input} from '@directwerk/ui/components/input'

import SelectControl from '@/components/studio/SelectControl'
import LevelSelect from '@/components/studio/LevelSelect'
import type {AccessPolicy} from '@directwerk/api/types'

import type {RssWizardStepDef} from './types'

export function RssWizardStepPills({
    steps,
    step,
}: {
    steps: ReadonlyArray<RssWizardStepDef>
    step: string
}): React.JSX.Element {
    return (
        <ol className={style({display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 'ui-xs', fontWeight: 'medium', color: 'neutral-subdued'})}>
            {steps.map(({id, label}) => (
                <li
                    aria-current={step === id ? 'step' : undefined}
                    key={id}
                    className={step === id ? stepActive : stepInactive}
                >
                    {label}
                </li>
            ))}
        </ol>
    )
}

export function IdCheckboxList({
    items,
    selectedIds,
    onChange,
    disabled,
}: {
    items: ReadonlyArray<{id: number; name: string}>
    selectedIds: Set<number>
    onChange: (next: Set<number>) => void
    disabled: boolean
}): React.JSX.Element {
    return (
        <ul className={style({display: 'grid', gap: 8})}>
            {items.map((item) => (
                <li key={item.id}>
                    <label className={style({display: 'flex', alignItems: 'center', gap: 8, fontSize: 'body-sm'})}>
                        <input
                            checked={selectedIds.has(item.id)}
                            disabled={disabled}
                            onChange={(event) => {
                                const next = new Set(selectedIds)
                                if (event.target.checked) {
                                    next.add(item.id)
                                } else {
                                    next.delete(item.id)
                                }
                                onChange(next)
                            }}
                            type="checkbox"
                        />
                        {item.name}
                    </label>
                </li>
            ))}
        </ul>
    )
}

export function AccessPolicyFields({
    accessPolicy,
    onAccessPolicyChange,
    requiredLevelSortOrder,
    onRequiredLevelChange,
    disabled,
    ariaLabel,
    freeLabel,
    paidLabel,
    levelLabel,
    levelHint,
}: {
    accessPolicy: AccessPolicy
    onAccessPolicyChange: (policy: AccessPolicy) => void
    requiredLevelSortOrder: number | null
    onRequiredLevelChange: (value: number | null) => void
    disabled: boolean
    ariaLabel: string
    freeLabel: string
    paidLabel: string
    levelLabel: string
    levelHint?: string
}): React.JSX.Element {
    return (
        <>
            <SelectControl
                aria-label={ariaLabel}
                disabled={disabled}
                onChange={(event) =>
                    onAccessPolicyChange(event.target.value === 'PAID' ? 'PAID' : 'FREE')
                }
                value={accessPolicy}
            >
                <option value="FREE">{freeLabel}</option>
                <option value="PAID">{paidLabel}</option>
            </SelectControl>
            {accessPolicy === 'PAID' ? (
                <label className={style({display: 'grid', gap: 4})}>
                    <span className={style({fontSize: 'body-sm', fontWeight: 'medium'})}>{levelLabel}</span>
                    <LevelSelect
                        disabled={disabled}
                        onChange={onRequiredLevelChange}
                        value={requiredLevelSortOrder}
                    />
                    {levelHint != null ? (
                        <span className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>{levelHint}</span>
                    ) : null}
                </label>
            ) : null}
        </>
    )
}

export function BulkImportPanel({
    pendingCount,
    alreadyImportedCount,
    itemNounPlural,
    busy,
    onBulkImport,
    children,
}: {
    pendingCount: number
    alreadyImportedCount: number
    itemNounPlural: string
    busy: boolean
    onBulkImport: () => void
    children: React.ReactNode
}): React.JSX.Element {
    return (
        <div className={style({display: 'grid', gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'neutral-subtle', padding: 16})}>
            <div>
                <p className={style({fontSize: 'body-sm', fontWeight: 'medium'})}>Stapelimport im Hintergrund</p>
                <p className={style({marginTop: 4, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                    {pendingCount} neue {itemNounPlural} mit diesen Einstellungen importieren
                    {alreadyImportedCount > 0
                        ? ` (${alreadyImportedCount} bereits vorhanden werden übersprungen)`
                        : ''}
                    . Du erhältst eine E-Mail, sobald der Import fertig ist.
                </p>
            </div>
            {children}
            <div>
                <Button
                    disabled={busy || pendingCount === 0}
                    onClick={onBulkImport}
                    type="button"
                    variant="outline"
                >
                    {busy
                        ? 'Wird gestartet…'
                        : `${pendingCount} ${itemNounPlural} als Hintergrund-Job importieren`}
                </Button>
            </div>
        </div>
    )
}

export function OptionalCreateNameField({
    canCreate,
    label,
    placeholder,
    value,
    onChange,
    disabled,
    adminOnlyHint,
}: {
    canCreate: boolean
    label: string
    placeholder: string
    value: string
    onChange: (value: string) => void
    disabled: boolean
    adminOnlyHint?: string
}): React.JSX.Element | null {
    if (canCreate) {
        return (
            <label className={style({display: 'grid', gap: 4})}>
                <span className={style({fontSize: 'body-sm', fontWeight: 'medium'})}>{label}</span>
                <Input
                    disabled={disabled}
                    maxLength={255}
                    onChange={(event) => onChange(event.target.value)}
                    placeholder={placeholder}
                    value={value}
                />
            </label>
        )
    }
    if (adminOnlyHint != null) {
        return <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{adminOnlyHint}</p>
    }
    return null
}
