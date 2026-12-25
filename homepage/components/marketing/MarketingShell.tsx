'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import BrandTheme from '@directwerk/ui/components/brand-theme'

import {useLocale} from '@/components/i18n/LocaleProvider'
import MarketingFooter from '@/components/marketing/MarketingFooter'
import MarketingHeader from '@/components/marketing/MarketingHeader'

/** Directwerk platform brand — espresso primary + cool slate secondary for atmosphere. */
const DIRECTWERK_PRIMARY = '#3f352b'
const DIRECTWERK_SECONDARY = '#3d6b78'

export default function MarketingShell({
    children,
}: {
    children: React.ReactNode
}): React.JSX.Element {
    const {dictionary} = useLocale()

    return (
        <BrandTheme
            className="dw-brand dw-web-shell"
            primaryHex={DIRECTWERK_PRIMARY}
            secondaryHex={DIRECTWERK_SECONDARY}
        >
            <a
                className={style({zIndex: 50, borderRadius: 'default', backgroundColor: 'accent', paddingX: 16, paddingY: 8, color: 'white'}) + 'sr-only'}
                href="#main-content"
            >
                {dictionary.shell.skipToContent}
            </a>
            <MarketingHeader />
            <main id="main-content" tabIndex={-1}>
                {children}
            </main>
            <MarketingFooter />
        </BrandTheme>
    )
}
