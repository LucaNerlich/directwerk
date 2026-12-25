'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Progress} from '@directwerk/ui/components/progress'
import {useId} from 'react'

const fallbackCard = style({borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', backgroundColor: 'layer-1', padding: 16})

export default function UploadProgress({
    file,
    progress,
    className,
}: {
    file: File
    progress: number
    className?: string
}): React.JSX.Element {
    const nameId = useId()
    const percent = Math.min(100, Math.max(0, Math.round(progress)))
    return (
        <div
            aria-busy={percent < 100}
            className={className ?? fallbackCard}
        >
            <div className={style({marginBottom: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 'ui-xs'})}>
                <span id={nameId} className={style({truncate: true, fontWeight: 'medium'})}>{file.name}</span>
                <span aria-hidden="true" className={style({flexShrink: 0, color: 'neutral-subdued'})}>{percent} %</span>
            </div>
            <Progress
                value={percent}
                aria-labelledby={nameId}
                aria-valuetext={`${percent} Prozent hochgeladen`}
            />
            <p className={style({marginTop: 4, fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                {percent >= 100 ? 'Wird abgeschlossen…' : 'Hochladen… Bitte diese Seite nicht schließen.'}
            </p>
        </div>
    )
}
