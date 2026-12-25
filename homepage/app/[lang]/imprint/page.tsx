import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {Metadata} from 'next'
import {notFound} from 'next/navigation'

import {getImprint} from '@directwerk/legal'
import LegalArticle from '@directwerk/ui/components/legal-article'

import {isLocale} from '@/lib/i18n/config'
import {hrefFor, localeAlternates} from '@/lib/i18n/pathname'
import {getDictionary} from '@/lib/i18n/get-dictionary'

export async function generateMetadata({
    params,
}: {
    params: Promise<{lang: string}>
}): Promise<Metadata> {
    const {lang: rawLang} = await params
    if (!isLocale(rawLang)) {
        return {}
    }
    const dict = await getDictionary(rawLang)
    return {
        title: dict.meta.imprintTitle,
        description: dict.meta.imprintDescription,
        alternates: {
            canonical: hrefFor(rawLang, '/imprint'),
            languages: localeAlternates('/imprint'),
        },
    }
}

export default async function ImprintPage({
    params,
}: {
    params: Promise<{lang: string}>
}): Promise<React.JSX.Element> {
    const {lang: rawLang} = await params
    if (!isLocale(rawLang)) {
        notFound()
    }

    return (
        <div className={style({paddingBottom: 64})}>
            <section className="marketing-section">
                <div className={style({maxWidth: 896}) + ' marketing-container'}>
                    <LegalArticle
                        page={getImprint(rawLang)}
                        updatedLabel={rawLang === 'en' ? 'Last updated:' : 'Stand:'}
                    />
                </div>
            </section>
        </div>
    )
}
