import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ComponentProps} from 'react'

const card = style({
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
    padding: 16,
    borderRadius: 'xl',
    backgroundColor: 'layer-1',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    boxShadow: 'elevated',
    overflow: 'hidden',
})
const header = style({display: 'flex', flexDirection: 'column', gap: 4})
const title = style({font: 'title'})
const description = style({font: 'body-sm', color: 'neutral-subdued'})
const content = style({display: 'flex', flexDirection: 'column', gap: 12})
const footer = style({
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
})

function Card({
    className,
    children,
    size: _size,
    ...props
}: ComponentProps<'div'> & {size?: 'default' | 'sm'}): React.JSX.Element {
    return (
        <div className={card + (className ? ` ${className}` : '')} data-slot="card" data-dw-surface="panel" {...props}>
            {children}
        </div>
    )
}
function CardHeader({className, ...props}: ComponentProps<'div'>): React.JSX.Element {
    return <div className={header + (className ? ` ${className}` : '')} {...props} />
}
function CardTitle({className, ...props}: ComponentProps<'div'>): React.JSX.Element {
    return <div className={title + (className ? ` ${className}` : '')} {...props} />
}
function CardDescription({className, ...props}: ComponentProps<'div'>): React.JSX.Element {
    return <div className={description + (className ? ` ${className}` : '')} {...props} />
}
function CardAction({className, ...props}: ComponentProps<'div'>): React.JSX.Element {
    return <div className={className} {...props} />
}
function CardContent({className, ...props}: ComponentProps<'div'>): React.JSX.Element {
    return <div className={content + (className ? ` ${className}` : '')} {...props} />
}
function CardFooter({className, ...props}: ComponentProps<'div'>): React.JSX.Element {
    return <div className={footer + (className ? ` ${className}` : '')} {...props} />
}

export {Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent}
