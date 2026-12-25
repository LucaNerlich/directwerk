import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ReactNode} from 'react'

const wrapper = style({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 208,
    paddingX: 24,
    paddingY: 40,
    textAlign: 'center',
    borderRadius: 'xl',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'gray-300',
    backgroundColor: 'layer-1',
})
const icon = style({
    marginBottom: 16,
    padding: 12,
    borderRadius: 'full',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    color: 'neutral-subdued',
})
const title = style({font: 'heading'})
const description = style({font: 'body-sm', color: 'neutral-subdued', maxWidth: 448, marginTop: 8})
const action = style({marginTop: 20})

export default function EmptyState({
    icon: iconNode,
    title: titleText,
    description: descriptionText,
    action: actionNode,
    className,
}: {
    icon?: ReactNode
    title: string
    description?: ReactNode
    action?: ReactNode
    className?: string
}): React.JSX.Element {
    return (
        <div className={wrapper + (className ? ` ${className}` : '')} data-dw-surface="empty">
            {iconNode !== undefined ? <div className={icon}>{iconNode}</div> : null}
            <h2 className={title}>{titleText}</h2>
            {descriptionText !== undefined ? (
                <div className={description}>{descriptionText}</div>
            ) : null}
            {actionNode !== undefined ? <div className={action}>{actionNode}</div> : null}
        </div>
    )
}
