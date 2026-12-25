import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import StatCard from '@directwerk/ui/components/stat-card'

import SectionLabel from '@/components/marketing/SectionLabel'
import type {Dictionary} from '@/lib/i18n/get-dictionary'

export default function ProductStackSection({
    copy,
}: {
    copy: Dictionary['products']
}): React.JSX.Element {
    return (
        <section className="marketing-section" id="products">
            <div className="marketing-container">
                <SectionLabel>{copy.sectionLabel}</SectionLabel>
                <h2 className={style({marginTop: 16, maxWidth: 672, textWrap: 'balance', fontSize: {default: 'heading-2xl', sm: 'heading-3xl'}, fontWeight: 'bold'})}>
                    {copy.title}
                </h2>
                <p className={style({marginTop: 16, maxWidth: 672, color: 'neutral-subdued'})}>{copy.body}</p>
                <div className={style({marginTop: 40, display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})}>
                    {copy.items.map((product) => (
                        <StatCard
                            className="dw-neo"
                            hint={product.copy}
                            key={product.name}
                            label={product.role}
                            value={product.name}
                        />
                    ))}
                </div>
            </div>
        </section>
    )
}
