'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Input} from '@directwerk/ui/components/input'

import {useId} from 'react'

import type {AccessPolicy} from '@directwerk/api/types'

export default function AccessPolicySelect({
    value,
    onChange,
    disabled = false,
}: {
    value: AccessPolicy
    onChange: (policy: AccessPolicy) => void
    disabled?: boolean
}) {
    const groupId = useId()
    const hintId = `${groupId}-hint`
    const freeHintId = `${groupId}-free-hint`
    const paidHintId = `${groupId}-paid-hint`
    return (
        <fieldset
            aria-describedby={hintId}
            className={style({margin: 0, display: 'flex', minWidth: 0, flexDirection: 'column', gap: 8, borderWidth: 0, padding: 0})}
            disabled={disabled}
        >
            <legend className={style({fontSize: 'body-sm', fontWeight: 'bold'})}>Zugriff</legend>
            <p className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})} id={hintId}>
                Frei ist öffentlich. Bezahlt blendet den Inhalt für alle ohne
                passende Stufe aus.
            </p>
            <label className={style({display: 'flex', cursor: 'pointer', alignItems: 'center', gap: 8, fontSize: 'body-sm'})}>
                <Input
                    aria-describedby={freeHintId}
                    className={style({size: 16, flexShrink: 0})} type="radio"
                    name={`accessPolicy-${groupId}`}
                    checked={value === 'FREE'}
                    onChange={() => onChange('FREE')}
                />
                Frei
            </label>
            <p className={style({paddingStart: 24, fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})} id={freeHintId}>
                Für alle sichtbar, auch ohne Abo.
            </p>
            <label className={style({display: 'flex', cursor: 'pointer', alignItems: 'center', gap: 8, fontSize: 'body-sm'})}>
                <Input
                    aria-describedby={paidHintId}
                    className={style({size: 16, flexShrink: 0})} type="radio"
                    name={`accessPolicy-${groupId}`}
                    checked={value === 'PAID'}
                    onChange={() => onChange('PAID')}
                />
                Bezahlt
            </label>
            <p className={style({paddingStart: 24, fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})} id={paidHintId}>
                Nur mit passender Stufe. Mindest-Stufe unten wählen.
            </p>
        </fieldset>
    )
}
