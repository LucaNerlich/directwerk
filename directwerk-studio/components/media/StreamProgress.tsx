'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Progress} from '@directwerk/ui/components/progress'
import {useId} from 'react'

const fallbackCard = style({borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', backgroundColor: 'layer-1', padding: 16})

export default function StreamProgress({
    label,
    progress,
    detail = 'Wird nach S3 gestreamt…',
    className,
}: {
    label: string
    progress: number | null
    detail?: string
    className?: string
}): React.JSX.Element {
    const nameId = useId()
    const percent =
        progress === null ? null : Math.min(100, Math.max(0, Math.round(progress)))
    return (
        <div
            aria-busy={percent === null || percent < 100}
            className={className ?? fallbackCard}
        >
            <div className={style({marginBottom: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 'ui-xs'})}>
                <span id={nameId} className={style({truncate: true, fontWeight: 'medium'})}>
                    {label}
                </span>
                <span aria-hidden="true" className={style({flexShrink: 0, color: 'neutral-subdued'})}>
                    {percent === null ? '…' : `${percent} %`}
                </span>
            </div>
            <Progress
                value={percent ?? 0}
                aria-labelledby={nameId}
                aria-valuetext={percent === null ? 'Unbekannter Fortschritt' : `${percent} Prozent`}
            />
            <p className={style({marginTop: 4, fontSize: 'ui-xs', color: 'neutral-subdued'})}>{detail}</p>
        </div>
    )
}
