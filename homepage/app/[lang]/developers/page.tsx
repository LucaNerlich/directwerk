import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {Metadata} from 'next'
import {notFound} from 'next/navigation'

import ApiHighlightTable from '@/components/marketing/ApiHighlightTable'
import {ChevronRightIcon} from '@/components/marketing/MarketingIcons'
import CodeBlock from '@/components/marketing/CodeBlock'
import DocsCta from '@/components/marketing/DocsCta'
import OptionalOAuthSnippet from '@/components/marketing/OptionalOAuthSnippet'
import SectionLabel from '@/components/marketing/SectionLabel'
import {
    ERROR_EXAMPLE,
    RESPONSE_ENVELOPE_EXAMPLE,
    type ApiHighlight,
} from '@/lib/api-docs/highlights'
import {SITE_CONFIG_CURL} from '@/lib/api-docs/snippets'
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
        title: dict.meta.developersTitle,
        description: dict.meta.developersDescription,
        alternates: {
            canonical: hrefFor(rawLang, '/developers'),
            languages: localeAlternates('/developers'),
        },
    }
}

export default async function DevelopersPage({
    params,
}: {
    params: Promise<{lang: string}>
}): Promise<React.JSX.Element> {
    const {lang: rawLang} = await params
    if (!isLocale(rawLang)) {
        notFound()
    }
    const dict = await getDictionary(rawLang)
    const copy = dict.developers
    const common = dict.common
    const highlights = copy.highlights as ApiHighlight[]

    return (
        <div className={style({paddingBottom: 64})}>
            <section className="marketing-section">
                <div className="marketing-container marketing-container-4xl">
                    <SectionLabel>{copy.sectionLabel}</SectionLabel>
                    <h1 className={style({marginTop: 16, textWrap: 'balance', font: {default: 'heading-3xl', sm: 'heading-3xl'}, fontWeight: 'bold'})}>
                        {copy.title}
                    </h1>
                    <p className={style({marginTop: 24, font: 'body-lg', color: 'neutral-subdued'})}>
                        {copy.introBefore}{' '}
                        <strong className={style({fontWeight: 'medium', color: 'neutral'})}>{copy.introStrong}</strong>{' '}
                        {copy.introAfter}
                    </p>
                </div>
            </section>

            <section className={style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'}) + ' marketing-section'}>
                <div className="marketing-container marketing-container-4xl">
                    <h2 className={style({font: 'title-2xl', fontWeight: 'bold'})}>
                        {copy.integratorTitle}
                    </h2>
                    <ul className={style({marginTop: 24, display: 'flex', flexDirection: 'column', gap: 12, color: 'neutral-subdued'})}>
                        {copy.integratorBullets.map((bullet) => (
                            <li className={style({display: 'flex', gap: 12, font: 'body-sm'})} key={bullet}>
                                <span aria-hidden="true" className={style({display: 'flex', color: 'neutral'})}>
                                    <ChevronRightIcon />
                                </span>
                                {bullet}
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            <section className="marketing-section">
                <div className={style({display: 'flex', flexDirection: 'column', gap: 24}) + ' marketing-container marketing-container-4xl'}>
                    <div>
                        <h2 className={style({font: 'title-2xl', fontWeight: 'bold'})}>
                            {copy.endpointsTitle}
                        </h2>
                        <p className={style({marginTop: 8, font: 'body-sm', color: 'neutral-subdued'})}>{copy.endpointsBody}</p>
                    </div>
                    <ApiHighlightTable
                        highlights={highlights}
                        labels={{
                            method: copy.tableMethod,
                            path: copy.tablePath,
                            description: copy.tableDescription,
                        }}
                    />
                </div>
            </section>

            <section className={style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'}) + ' marketing-section'}>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 32}) + ' marketing-container marketing-container-4xl'}>
                    <div>
                        <h2 className={style({font: 'title-2xl', fontWeight: 'bold'})}>
                            {copy.siteConfigTitle}
                        </h2>
                        <p className={style({marginTop: 8, font: 'body-sm', color: 'neutral-subdued'})}>{copy.siteConfigBody}</p>
                    </div>
                    <CodeBlock
                        code={SITE_CONFIG_CURL}
                        copiedLabel={common.copied}
                        copyLabel={common.copy}
                        label="GET /api/v1/public/site-config"
                    />
                    <OptionalOAuthSnippet
                        copiedLabel={common.copied}
                        copyLabel={common.copy}
                        hideLabel={copy.oauthHide}
                        note={copy.oauthNote}
                        showLabel={copy.oauthShow}
                    />
                </div>
            </section>

            <section className="marketing-section">
                <div className={style({display: 'flex', flexDirection: 'column', gap: 24}) + ' marketing-container marketing-container-4xl'}>
                    <h2 className={style({font: 'title-2xl', fontWeight: 'bold'})}>{copy.responseTitle}</h2>
                    <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                        {copy.responseBodyBefore}{' '}
                        <code className={style({borderRadius: 'default', backgroundColor: 'neutral-subtle', paddingX: 4, paddingY: 2, font: 'ui-xs', fontFamily: 'code'})}>code</code>
                        {copy.responseBodyAfter}
                    </p>
                    <div className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', lg: 'repeat(2, 1fr)'}})}>
                        <div>
                            <p className={style({marginBottom: 8, font: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                                {copy.successLabel}
                            </p>
                            <pre className={style({overflowX: 'auto', borderRadius: 'xl', padding: 16, font: 'ui-xs', fontFamily: 'code'}) + ' dw-neo'}>
                                {RESPONSE_ENVELOPE_EXAMPLE}
                            </pre>
                        </div>
                        <div>
                            <p className={style({marginBottom: 8, font: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                                {copy.moduleDisabledLabel}
                            </p>
                            <pre className={style({overflowX: 'auto', borderRadius: 'xl', padding: 16, font: 'ui-xs', fontFamily: 'code'}) + ' dw-neo'}>
                                {ERROR_EXAMPLE}
                            </pre>
                        </div>
                    </div>
                </div>
            </section>

            <section className={style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'}) + ' marketing-section'}>
                <div className="marketing-container marketing-container-4xl">
                    <DocsCta copy={copy} />
                </div>
            </section>
        </div>
    )
}
