'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Skeleton} from '@directwerk/ui/components/skeleton'

/**
 * Shared loading placeholders for admin pages. Each block is aria-hidden;
 * callers keep a separate polite live-region sentence (e.g. "Loading
 * tenants…") so assistive technology announces progress exactly once.
 */
export function AdminLoadingText({text}: {text: string}): React.JSX.Element {
    return (
        <p aria-live="polite" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
            {text}
        </p>
    )
}

export function StatCardsSkeleton(): React.JSX.Element {
    return (
        <div aria-hidden="true" className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)'}})}>
            {[0, 1, 2, 3].map((index) => (
                <div
                    className={style({borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 20, boxShadow: 'elevated'})}
                    key={index}
                >
                    <Skeleton className={style({height: 12, width: 96})} />
                    <Skeleton className={style({marginTop: 12, height: 32, width: 64})} />
                    <Skeleton className={style({marginTop: 12, height: 16, width: 112})} />
                </div>
            ))}
        </div>
    )
}

export function TableSkeleton({rows = 5}: {rows?: number}): React.JSX.Element {
    return (
        <div
            aria-hidden="true"
            className={style({overflow: 'hidden', borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', boxShadow: 'elevated'})}
        >
            <div className={style({display: 'flex', flexDirection: 'column', gap: 0})}>
                {Array.from({length: rows}, (_, index) => (
                    <div className={style({display: 'flex', alignItems: 'center', gap: 16, padding: 16})} key={index}>
                        <Skeleton className={style({height: 16, width: '25%'})} />
                        <Skeleton className={style({height: 16, width: '33.333%'})} />
                        <Skeleton className={style({display: {default: 'none', sm: 'block'}, height: 16, width: '20%'})} />
                        <Skeleton className={style({marginStart: 'auto', height: 24, width: 64, flexShrink: 0})} />
                    </div>
                ))}
            </div>
        </div>
    )
}

export function FormSkeleton(): React.JSX.Element {
    return (
        <div
            aria-hidden="true"
            className={style({display: 'grid', gap: 16, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 20, boxShadow: 'elevated', gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})}
        >
            {[0, 1, 2, 3].map((index) => (
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})} key={index}>
                    <Skeleton className={style({height: 16, width: 80})} />
                    <Skeleton className={style({height: 36, width: 'full'})} />
                </div>
            ))}
        </div>
    )
}
