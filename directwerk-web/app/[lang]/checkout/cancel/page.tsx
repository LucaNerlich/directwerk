import {ButtonLink} from '@directwerk/ui/components/button'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import Link from 'next/link'
import {notFound} from 'next/navigation'

import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'

import {isLocale} from '@/lib/i18n/config'
import {getDictionary} from '@/lib/i18n/getDictionary'
import {localizedPath} from '@/lib/i18n/paths'

export default async function CheckoutCancelPage({
    params,
}: {
    params: Promise<{lang: string}>
}): Promise<React.JSX.Element> {
    const {lang: langParam} = await params
    if (!isLocale(langParam)) {
        notFound()
    }
    const lang = langParam
    const {billing, nav} = await getDictionary(lang)
    return (
        <PageStack className="dw-page-container">
            <PageHeader
                title={billing.cancelTitle}
                description={billing.cancelDescription}
            />
            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 12})}>
                <ButtonLink href={localizedPath(lang, '/pricing')}>
                    {nav.backToPricing}
                </ButtonLink>
                <ButtonLink href={localizedPath(lang, '/account')} variant={'outline'}>
                    {nav.toAccount}
                </ButtonLink>
            </div>
        </PageStack>
    )
}
