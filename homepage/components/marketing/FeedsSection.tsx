import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import SectionLabel from '@/components/marketing/SectionLabel'
import FeedBuilderMock from '@/components/marketing/FeedBuilderMock'
import type {Dictionary} from '@/lib/i18n/get-dictionary'

export default function FeedsSection({
    copy,
    feedBuilder,
}: {
    copy: Dictionary['feeds']
    feedBuilder: Dictionary['feedBuilder']
}): React.JSX.Element {
    return (
        <section className="marketing-section" id="feeds">
            <div className="marketing-container">
                <SectionLabel>{copy.sectionLabel}</SectionLabel>
                <h2 className={style({marginTop: 16, maxWidth: 672, textWrap: 'balance', fontSize: {default: 'heading-2xl', sm: 'heading-3xl'}, fontWeight: 'bold'})}>
                    {copy.title}
                </h2>
                <p className={style({marginTop: 16, maxWidth: 672, color: 'neutral-subdued'})}>{copy.body}</p>
                <div className={style({marginTop: 40, display: 'grid', alignItems: 'start', gap: 16, gridTemplateColumns: {default: 'auto', lg: 'repeat(2, 1fr)'}})}>
                    <div className={style({display: 'grid', gap: 16})}>
                        {copy.types.map((feed) => (
                            <article className={style({borderRadius: 'xl', padding: 24}) + ' dw-neo'} key={feed.title}>
                                <h3 className={style({fontWeight: 'bold'})}>{feed.title}</h3>
                                <p className={style({marginTop: 8, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                                    {feed.copy}
                                </p>
                            </article>
                        ))}
                    </div>
                    <FeedBuilderMock copy={feedBuilder} />
                </div>
            </div>
        </section>
    )
}
