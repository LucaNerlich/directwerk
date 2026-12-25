import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ReactNode} from 'react'

const wrapper = style({
    width: 'full',
    overflowX: 'auto',
    borderRadius: 'xl',
    backgroundColor: 'layer-1',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    boxShadow: 'elevated',
})

export default function ResponsiveTable({
    children,
    className,
    label,
}: {
    children: ReactNode
    className?: string
    label?: string
}): React.JSX.Element {
    return (
        <div
            aria-label={label}
            className={wrapper + (className ? ` ${className}` : '')}
            role={label === undefined ? undefined : 'region'}
            tabIndex={label === undefined ? undefined : 0}
        >
            {children}
        </div>
    )
}
