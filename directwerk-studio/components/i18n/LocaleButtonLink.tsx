'use client'

import {ButtonLink, type ButtonLinkProps} from '@directwerk/ui/components/button'

import {useLocalizedPath} from '@/components/i18n/useLocalizedPath'

export default function LocaleButtonLink({href, ...props}: ButtonLinkProps): React.JSX.Element {
    const localize = useLocalizedPath()
    return <ButtonLink href={localize(href)} {...props} />
}
