import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ReactNode} from 'react'

const card = style({
    padding: 20,
    borderRadius: 'xl',
    backgroundColor: 'layer-1',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    boxShadow: 'elevated',
})
const label = style({font: 'detail-sm', fontWeight: 'bold', color: 'neutral-subdued', textTransform: 'uppercase'})
const value = style({font: 'title-2xl', marginTop: 8})
const hint = style({font: 'body-sm', color: 'neutral-subdued', marginTop: 4})
const footer = style({font: 'body-sm', marginTop: 12})

export default function StatCard({
    label: labelText,
    value: valueNode,
    hint: hintNode,
    footer: footerNode,
    className,
}: {
    label: string
    value: ReactNode
    hint?: ReactNode
    footer?: ReactNode
    className?: string
}): React.JSX.Element {
    return (
        <div className={card + (className ? ` ${className}` : '')} data-dw-surface="panel">
            <p className={label}>{labelText}</p>
            <p className={value}>{valueNode}</p>
            {hintNode !== undefined ? <p className={hint}>{hintNode}</p> : null}
            {footerNode !== undefined ? <div className={footer}>{footerNode}</div> : null}
        </div>
    )
}
