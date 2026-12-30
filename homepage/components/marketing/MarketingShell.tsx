'use client'

import BrandTheme from '@directwerk/ui/components/brand-theme'

import {useLocale} from '@/components/i18n/LocaleProvider'
import MarketingFooter from '@/components/marketing/MarketingFooter'
import MarketingHeader from '@/components/marketing/MarketingHeader'

export default function MarketingShell({
    children,
}: {
    children: React.ReactNode
}): React.JSX.Element {
    const {dictionary} = useLocale()

    return (
        <BrandTheme className="dw-brand dw-web-shell">
            <a className="dw-skip-link" href="#main-content">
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
