import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ReactNode} from 'react'

const base = style({
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
    padding: 20,
    borderRadius: 'xl',
    backgroundColor: 'layer-1',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    boxShadow: 'elevated',
})
const withMedia = style({
    display: 'grid',
    gridTemplateColumns: {default: '1fr', sm: 'minmax(0, 1fr) auto'},
    alignItems: 'center',
    gap: 16,
    padding: 20,
    borderRadius: 'xl',
    backgroundColor: 'layer-1',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    boxShadow: 'elevated',
})
const copyWrapper = style({display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0})
const eyebrow = style({font: 'detail-sm', fontWeight: 'bold', color: 'neutral-subdued', textTransform: 'uppercase', marginBottom: 8})
const title = style({font: 'heading-lg'})
const description = style({font: 'body-sm', color: 'neutral-subdued', marginTop: 4})
const media = style({justifySelf: {default: 'start', sm: 'end'}})

export default function FeatureCard({
    eyebrow: eyebrowText,
    title: titleText,
    description: descriptionText,
    children,
    media: mediaNode,
    className,
}: {
    eyebrow?: ReactNode
    title: ReactNode
    description?: ReactNode
    children?: ReactNode
    media?: ReactNode
    className?: string
}): React.JSX.Element {
    const copy = (
        <div>
            {eyebrowText !== undefined ? <p className={eyebrow}>{eyebrowText}</p> : null}
            <h2 className={title}>{titleText}</h2>
            {descriptionText !== undefined ? <p className={description}>{descriptionText}</p> : null}
        </div>
    )

    if (mediaNode != null) {
        return (
            <div className={withMedia + (className ? ` ${className}` : '')} data-dw-surface="panel">
                <div className={copyWrapper}>
                    {copy}
                    {children}
                </div>
                <div className={media}>{mediaNode}</div>
            </div>
        )
    }

    return (
        <div className={base + (className ? ` ${className}` : '')} data-dw-surface="panel">
            {copy}
            {children}
        </div>
    )
}
