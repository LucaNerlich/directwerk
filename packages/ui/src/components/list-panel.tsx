import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ComponentProps} from 'react'

const panel = style({
    overflow: 'hidden',
    borderRadius: 'xl',
    backgroundColor: 'layer-1',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    boxShadow: 'elevated',
    margin: 0,
    padding: 0,
    listStyleType: 'none',
})
const row = style({
    display: 'flex',
    flexDirection: {default: 'column', sm: 'row'},
    alignItems: {default: 'start', sm: 'center'},
    justifyContent: 'space-between',
    gap: 12,
    padding: 16,
    borderTopWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
})

export default function ListPanel({className, ...props}: ComponentProps<'ul'>): React.JSX.Element {
    return (
        <ul className={panel + (className ? ` ${className}` : '')} data-dw-surface="panel" {...props} />
    )
}

export function ListPanelRow({className, ...props}: ComponentProps<'li'>): React.JSX.Element {
    return <li className={row + (className ? ` ${className}` : '')} {...props} />
}
