import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ReactNode} from 'react'

const stack = style({display: 'flex', flexDirection: 'column', gap: 32})

export default function PageStack({
    children,
    className,
}: {
    children: ReactNode
    className?: string
}): React.JSX.Element {
    return <div className={stack + (className ? ` ${className}` : '')}>{children}</div>
}
