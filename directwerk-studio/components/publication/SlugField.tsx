'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {HTML_SLUG_PATTERN} from '@directwerk/api/constants'
import {Input} from '@directwerk/ui/components/input'

import {useId} from 'react'

interface SlugFieldProps {
    value: string
    onChange: (value: string) => void
    disabled?: boolean
    checkTaken: (slug: string) => boolean
}

export default function SlugField({
    value,
    onChange,
    disabled = false,
    checkTaken,
}: SlugFieldProps): React.JSX.Element {
    const inputId = useId()
    const hintId = useId()
    const statusId = useId()

    const trimmed = value.trim()
    const isWellFormed = new RegExp(HTML_SLUG_PATTERN).test(trimmed)
    const isTaken = isWellFormed && checkTaken(trimmed)

    return (
        <div className={style({display: 'grid', gap: 8})}>
            <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})} htmlFor={inputId}>
                <span>Slug</span>
            </label>
            <Input
                aria-describedby={`${hintId} ${statusId}`}
                aria-invalid={isTaken || (trimmed.length > 0 && !isWellFormed)}
                disabled={disabled}
                id={inputId}
                maxLength={64}
                onChange={(event) => onChange(event.target.value)}
                pattern={HTML_SLUG_PATTERN}
                value={value}
            />
            <p className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})} id={hintId}>
                Kleinbuchstaben, Zahlen und Bindestriche. Wird in der öffentlichen URL
                verwendet.
            </p>
            {isTaken ? (
                <p className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'negative'})} id={statusId} role="alert">
                    Dieser Slug ist bereits vergeben.
                </p>
            ) : trimmed.length > 0 && !isWellFormed ? (
                <p className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'negative'})} id={statusId} role="alert">
                    Nur Buchstaben, Zahlen und Bindestriche (max. 64 Zeichen).
                </p>
            ) : trimmed.length > 0 ? (
                <p className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})} id={statusId} role="status">
                    Slug verfügbar.
                </p>
            ) : (
                <span className="sr-only" id={statusId} role="status" />
            )}
        </div>
    )
}
