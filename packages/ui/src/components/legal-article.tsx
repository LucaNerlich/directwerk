import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {LegalPage} from '@directwerk/legal'

const article = style({maxWidth: 768, display: 'flex', flexDirection: 'column', gap: 32})
const title = style({font: 'heading-2xl'})
const intro = style({font: 'body', color: 'neutral-subdued'})
const section = style({display: 'flex', flexDirection: 'column', gap: 8})
const heading = style({font: 'heading-lg'})
const paragraph = style({font: 'body-sm', color: 'neutral-subdued'})
const footer = style({font: 'detail-sm', color: 'neutral-subdued', borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', paddingTop: 16})

export default function LegalArticle({
    page,
    className,
    updatedLabel = 'Stand:',
}: {
    page: LegalPage
    className?: string
    updatedLabel?: string
}): React.JSX.Element {
    return (
        <article className={article + (className ? ` ${className}` : '')}>
            <header className={section}>
                <h1 className={title}>{page.title}</h1>
                <p className={intro}>{page.intro}</p>
            </header>
            {page.sections.map((sectionItem) => (
                <section className={section} key={sectionItem.heading}>
                    <h2 className={heading}>{sectionItem.heading}</h2>
                    {sectionItem.paragraphs.map((text, index) => (
                        <p className={paragraph} key={`${sectionItem.heading}-${index}`}>
                            {text}
                        </p>
                    ))}
                </section>
            ))}
            <footer className={footer}>
                {updatedLabel} {page.updated}
            </footer>
        </article>
    )
}
