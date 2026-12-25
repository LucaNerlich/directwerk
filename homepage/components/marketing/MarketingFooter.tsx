'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'

import {useLocale} from '@/components/i18n/LocaleProvider'
import {CONTACT_EMAIL, DOCS_URL} from '@/lib/marketing/constants'
import {hrefFor} from '@/lib/i18n/pathname'

export default function MarketingFooter(): React.JSX.Element {
    // Issue #447: the year was computed at build time in a statically prerendered client
    // component, so '© {year}' went stale until the next rebuild. The dictionary copy now omits
    // the year entirely rather than shipping a frozen one.
    const {lang, dictionary} = useLocale()
    const copy = dictionary.footer

    return (
        <footer className={style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-300'})}>
            <div className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 32, paddingY: 48, alignItems: {sm: 'start'}, justifyContent: {sm: 'space-between'}}) + ' marketing-container'}>
                <div>
                    <p className={style({fontSize: 'body-lg', fontWeight: 'bold'})}>Directwerk</p>
                    <p className={style({marginTop: 8, maxWidth: 384, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                        {copy.blurb}
                    </p>
                </div>
                <nav
                    aria-label={copy.navAria}
                    className={style({display: 'flex', flexDirection: 'column', gap: 8, fontSize: 'body-sm'})}
                >
                    {copy.navItems.map((item) => {
                        const external = 'external' in item && item.external
                        const href =
                            item.href === 'docs'
                                ? DOCS_URL
                                : external
                                  ? item.href
                                  : hrefFor(lang, item.href)
                        const className = style({color: 'neutral-subdued', textDecoration: 'none', transition: 'colors'})
                        const key = `${item.href}-${item.label}`
                        // Issue #444: internal footer links used <a>, forcing a full reload and
                        // re-downloading the RSC payload; the header already uses next/link.
                        if (external || item.href === 'docs') {
                            return (
                                <a
                                    className={className}
                                    href={href}
                                    key={key}
                                    rel="noopener noreferrer"
                                    target="_blank"
                                >
                                    {item.label}
                                </a>
                            )
                        }
                        return (
                            <Link className={className} href={href} key={key}>
                                {item.label}
                            </Link>
                        )
                    })}
                    <a
                        className={style({color: 'neutral-subdued', transition: 'colors'})}
                        href={`mailto:${CONTACT_EMAIL}`}
                    >
                        {copy.contact}
                    </a>
                </nav>
            </div>
            <div className={style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', paddingY: 24, fontSize: 'ui-xs', color: 'neutral-subdued'}) + ' marketing-container'}>
                {copy.copyright}
            </div>
        </footer>
    )
}
