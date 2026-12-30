import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {AddIcon} from '@/components/marketing/MarketingIcons'
import SectionLabel from '@/components/marketing/SectionLabel'
import type {Dictionary} from '@/lib/i18n/get-dictionary'

export default function FaqSection({
    copy,
}: {
    copy: Dictionary['faq']
}): React.JSX.Element {
    return (
        <section className="marketing-section" id="faq">
            <div className="marketing-container marketing-container-3xl">
                <SectionLabel>{copy.sectionLabel}</SectionLabel>
                <h2 className={style({marginTop: 16, textWrap: 'balance', font: {default: 'heading-2xl', sm: 'heading-3xl'}, fontWeight: 'bold'})}>
                    {copy.title}
                </h2>
                <div className={style({marginTop: 32, display: 'grid', gap: 12})}>
                    {copy.items.map((faq) => (
                        <details className={style({borderRadius: 'xl', paddingX: 24, paddingY: 16}) + ' dw-neo marketing-faq-item'} key={faq.question}>
                            <summary className={style({cursor: 'pointer', listStyleType: 'none', fontWeight: 'medium', borderRadius: 'default'}) + ' dw-focus-ring'}>
                                <span className={style({display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16})}>
                                    {faq.question}
                                    <span aria-hidden="true" className={style({color: 'neutral-subdued'}) + ' marketing-faq-icon'}><AddIcon /></span>
                                </span>
                            </summary>
                            <p className={style({marginTop: 12, font: 'body-sm', color: 'neutral-subdued'})}>
                                {faq.answer}
                            </p>
                        </details>
                    ))}
                </div>
            </div>
        </section>
    )
}
