import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {Metadata} from 'next'

import {PRIVACY} from '@directwerk/legal'
import LegalArticle from '@directwerk/ui/components/legal-article'

export const metadata: Metadata = {
    title: 'Privacy · Directwerk platform admin',
    description: 'How we protect your data and which rights you have.',
}

export default function AdminPrivacyPage(): React.JSX.Element {
    return (
        <main className={style({marginX: 'auto', width: 'full', maxWidth: 768, paddingX: 16, paddingY: 40})}>
            <LegalArticle page={PRIVACY} />
        </main>
    )
}
