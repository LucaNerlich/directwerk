import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {ButtonLink} from '@directwerk/ui/components/button'

import SectionLabel from '@/components/marketing/SectionLabel'
import type {Locale} from '@/lib/i18n/config'
import type {Dictionary} from '@/lib/i18n/get-dictionary'
import {hrefFor} from '@/lib/i18n/pathname'
import {DOCS_URL} from '@/lib/marketing/constants'

export default function DeveloperTeaserSection({
    copy,
    lang,
}: {
    copy: Dictionary['developerTeaser']
    lang: Locale
}): React.JSX.Element {
    return (
        <section className={style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'}) + ' marketing-section'}>
            <div className="marketing-container">
                <div className={style({display: 'grid', gap: 32, overflow: 'hidden', borderRadius: 'xl', padding: 32, gridTemplateColumns: {default: 'auto', lg: '1fr auto'}, alignItems: {lg: 'center'}}) + ' dw-glass'}>
                    <div>
                        <SectionLabel>{copy.sectionLabel}</SectionLabel>
                        <h2 className={style({marginTop: 16, textWrap: 'balance', font: 'heading-2xl', fontWeight: 'bold'})}>
                            {copy.title}
                        </h2>
                        <p className={style({marginTop: 16, maxWidth: 576, color: 'neutral-subdued'})}>{copy.body}</p>
                    </div>
                    <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: {lg: 'end'}})}>
                        <ButtonLink href={hrefFor(lang, '/developers')} size="lg">
                            {copy.ctaPrimary}
                        </ButtonLink>
                        <ButtonLink
                            href={DOCS_URL}
                            rel="noopener noreferrer"
                            size="lg"
                            target="_blank"
                            variant="outline"
                        >
                            {copy.ctaSecondary}
                        </ButtonLink>
                    </div>
                </div>
            </div>
        </section>
    )
}
