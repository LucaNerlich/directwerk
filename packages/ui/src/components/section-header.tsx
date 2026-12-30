import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ReactNode} from 'react'

const wrapper = style({
    display: 'flex',
    flexDirection: {default: 'column', sm: 'row'},
    alignItems: {default: 'start', sm: 'end'},
    justifyContent: 'space-between',
    gap: 12,
})
const heading = style({font: 'heading-lg', textWrap: 'balance'})
const subheading = style({font: 'heading', textWrap: 'balance'})
const description = style({font: 'body-sm', color: 'neutral-subdued', textWrap: 'pretty', marginTop: 4})
const actions = style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, flexShrink: 0})

export default function SectionHeader({
    title,
    description: descriptionText,
    action,
    as: Heading = 'h2',
    id,
    className,
}: {
    title: ReactNode
    description?: ReactNode
    action?: ReactNode
    as?: 'h2' | 'h3'
    id?: string
    className?: string
}): React.JSX.Element {
    return (
        <div className={wrapper + (className ? ` ${className}` : '')}>
            <div>
                <Heading className={Heading === 'h2' ? heading : subheading} id={id}>
                    {title}
                </Heading>
                {descriptionText !== undefined ? (
                    <p className={description}>{descriptionText}</p>
                ) : null}
            </div>
            {action !== undefined ? <div className={actions}>{action}</div> : null}
        </div>
    )
}
