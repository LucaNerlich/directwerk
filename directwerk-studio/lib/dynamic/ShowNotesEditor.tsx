'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import dynamic from 'next/dynamic'

function DeferredLoading({label}: {label: string}): React.JSX.Element {
    return <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{label} wird geladen…</p>
}

/** TipTap rich-text editor — client-only, ~100KB+ gzipped with extensions. */
export const ShowNotesEditor = dynamic(
    () => import('@/components/editors/ShowNotesEditor'),
    {
        ssr: false,
        loading: () => <DeferredLoading label="Editor" />,
    },
)
