import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {Metadata} from 'next'

import {IMPRINT} from '@directwerk/legal'
import LegalArticle from '@directwerk/ui/components/legal-article'

export const metadata: Metadata = {
    title: 'Imprint · Directwerk platform admin',
    description: 'Provider identification.',
}

export default function AdminImprintPage(): React.JSX.Element {
    return (
        <main className={style({marginX: 'auto', width: 'full', maxWidth: 768, paddingX: 16, paddingY: 40})}>
            <LegalArticle page={IMPRINT} />
        </main>
    )
}
