import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ReactNode} from 'react'

const header = style({
    display: 'flex',
    flexDirection: {default: 'column', sm: 'row'},
    alignItems: {default: 'start', sm: 'end'},
    justifyContent: 'space-between',
    gap: 16,
    paddingBottom: 24,
    borderBottomWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
})
const eyebrow = style({font: 'detail-sm', fontWeight: 'bold', color: 'neutral-subdued', textTransform: 'uppercase'})
const title = style({font: 'heading-2xl'})
const description = style({font: 'body', color: 'neutral-subdued', maxWidth: 672})
const actions = style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, flexShrink: 0})

export default function PageHeader({
    eyebrow: eyebrowText,
    title: titleText,
    description: descriptionText,
    actions: actionNodes,
    className,
}: {
    eyebrow?: string
    title: ReactNode
    description?: ReactNode
    actions?: ReactNode
    className?: string
}): React.JSX.Element {
    return (
        <header className={header + (className ? ` ${className}` : '')}>
            <div>
                {eyebrowText !== undefined ? (
                    <p className={eyebrow}>{eyebrowText}</p>
                ) : null}
                <h1 className={title}>{titleText}</h1>
                {descriptionText !== undefined ? (
                    <div className={description}>{descriptionText}</div>
                ) : null}
            </div>
            {actionNodes !== undefined ? <div className={actions}>{actionNodes}</div> : null}
        </header>
    )
}
