import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import SectionLabel from '@/components/marketing/SectionLabel'
import type {Dictionary} from '@/lib/i18n/get-dictionary'

export default function ProblemSolutionSection({
    copy,
}: {
    copy: Dictionary['problemSolution']
}): React.JSX.Element {
    return (
        <section className={style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'}) + ' marketing-section'} id="features">
            <div className="marketing-container">
                <SectionLabel>{copy.sectionLabel}</SectionLabel>
                <h2 className={style({marginTop: 16, maxWidth: 768, textWrap: 'balance', fontSize: {default: 'heading-2xl', sm: 'heading-3xl'}, fontWeight: 'bold'})}>
                    {copy.title}
                </h2>
                <div className={style({marginTop: 40, display: 'grid', gap: 24, gridTemplateColumns: {default: 'auto', lg: 'repeat(3, 1fr)'}})}>
                    {copy.pairs.map((item, index) => (
                        <article
                            className={style({borderRadius: 'xl', padding: 24}) + ' dw-neo'}
                            key={item.problem.slice(0, 24)}
                        >
                            <p className={style({fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                                {copy.challengeLabel.replace('{n}', String(index + 1))}
                            </p>
                            <p className={style({marginTop: 12, fontSize: 'body-sm'})}>{item.problem}</p>
                            <p className={style({marginTop: 16, fontSize: 'body-sm', fontWeight: 'medium'})}>
                                {item.solution}
                            </p>
                        </article>
                    ))}
                </div>
            </div>
        </section>
    )
}
