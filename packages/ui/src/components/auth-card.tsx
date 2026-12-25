import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {ReactNode} from 'react'

const main = style({
    display: 'grid',
    placeItems: 'center',
    minHeight: 'calc(100vh - 5rem)',
    paddingX: 16,
    paddingY: 48,
})
const card = style({
    width: 'full',
    maxWidth: 448,
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
    padding: 24,
    borderRadius: 'xl',
    backgroundColor: 'layer-1',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    boxShadow: 'elevated',
})
const title = style({font: 'heading-xl'})
const description = style({font: 'body-sm', color: 'neutral-subdued', marginTop: 4})
const footer = style({font: 'body-sm', color: 'neutral-subdued', borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', paddingTop: 16})

export default function AuthCard({
    title: titleText,
    description: descriptionText,
    children,
    footer: footerNode,
}: {
    title: string
    description?: string
    children: ReactNode
    footer?: ReactNode
}): React.JSX.Element {
    return (
        <main className={main}>
            <div className={card} data-dw-surface="auth">
                <div>
                    <h1 className={title}>{titleText}</h1>
                    {descriptionText !== undefined ? <p className={description}>{descriptionText}</p> : null}
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 20})}>
                    {children}
                    {footerNode !== undefined ? <div className={footer}>{footerNode}</div> : null}
                </div>
            </div>
        </main>
    )
}
