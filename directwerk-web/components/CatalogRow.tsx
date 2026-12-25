'use client'
import ButtonLink from '@/components/ButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {usePathname} from 'next/navigation'
import type {ReactNode} from 'react'


import CatalogMediaThumb from '@/components/CatalogMediaThumb'
import ContentMetaLine from '@/components/ContentMetaLine'
import {loginHref} from '@/lib/auth/loginHref'
import {unlockHref} from '@/lib/catalog/unlock'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'

/** Responsive catalog grid: 1 → 2 → 3 columns (matches downloads/pricing density). */
export const CATALOG_GRID_CLASSNAME = style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)'}})

/**
 * Locked-state CTA shared by episode and article cards: guests are sent to
 * login, subscribers toward the membership page (`unlockHref`).
 */
export function LockedCatalogAction({
    isAuthenticated,
}: {
    isAuthenticated: boolean
}): React.JSX.Element {
    const lang = useLocale()
    const pathname = usePathname()
    const {common, nav} = useDictionary()
    if (!isAuthenticated) {
        return (
            <ButtonLink href={loginHref(lang, pathname)} size={'sm'}>
                {nav.login}
            </ButtonLink>
        )
    }
    return (
        <ButtonLink href={unlockHref(lang)} size={'sm'}>
            {common.unlock}
        </ButtonLink>
    )
}

/**
 * Dense catalog tile for episode/article grids: optional cover, title link with
 * badge, meta line, optional excerpt, and CTA. Place inside a `ul` with
 * {@link CATALOG_GRID_CLASSNAME}.
 */
export default function CatalogRow({
    href,
    title,
    badge,
    metaItems = [],
    excerpt,
    imageUrl,
    imageAlt,
    action,
}: {
    href: string
    title: ReactNode
    badge?: ReactNode
    metaItems?: Array<ReactNode | null | undefined | false>
    excerpt?: string | null
    imageUrl?: string | null
    imageAlt?: string
    action: ReactNode
}): React.JSX.Element {
    return (
        <li
            className={style({display: 'flex', height: 'full', flexDirection: 'column', gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 16, boxShadow: 'elevated'})}
            data-dw-surface="panel"
        >
            <CatalogMediaThumb alt={imageAlt ?? ''} size="md" src={imageUrl} />
            <div className={style({minWidth: 0, flexGrow: 1, flexBasis: 0, display: 'flex', flexDirection: 'column', gap: 4})}>
                <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                    <Link className={style({fontWeight: 'medium'})} href={href}>
                        {title}
                    </Link>
                    {badge}
                </div>
                <ContentMetaLine items={metaItems} />
                {excerpt !== undefined && excerpt !== null && excerpt.length > 0 ? (
                    <p className={style({marginTop: 4, lineClamp: 2, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                        {excerpt}
                    </p>
                ) : null}
            </div>
            <div className={style({marginTop: 'auto', display: 'flex', flexShrink: 0, flexWrap: 'wrap', alignItems: 'center', gap: 8})}>{action}</div>
        </li>
    )
}
