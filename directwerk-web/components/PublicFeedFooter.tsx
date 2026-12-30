'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'

import {Card} from '@directwerk/ui/components/card'

import CopyUrlButton from '@/components/CopyUrlButton'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'

type PublicFeedKind = 'podcast' | 'articles'

/**
 * Compact catalog subscribe bar: public feed URL, copy action, and link to /feeds.
 */
export function PublicFeedStrip({
    kind,
    publicFeedUrl,
}: {
    kind: PublicFeedKind
    publicFeedUrl: string
}): React.JSX.Element {
    const lang = useLocale()
    const {catalog, nav, common} = useDictionary()
    const label =
        kind === 'podcast'
            ? catalog.publicPodcastFeedLabel
            : catalog.publicArticleFeedLabel
    return (
        <Card aria-label={common.subscribeFeedAria} role="region">
            <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 8, font: 'body-sm'})}>
                <span className={style({fontWeight: 'medium'})}>{catalog.publicFeedTitle}</span>
                <span
                    className={style({minWidth: 0, flexGrow: 1, flexBasis: 0, truncate: true, font: 'ui-xs', fontFamily: 'code', color: 'neutral-subdued'})}
                    title={publicFeedUrl}
                >
                    {publicFeedUrl}
                </span>
                <span className="sr-only">{label}</span>
                <CopyUrlButton context={label} url={publicFeedUrl} />
                <Link
                    className={style({fontWeight: 'medium'}) + ' dw-link'}
                    href={localizedPath(lang, '/feeds')}
                >
                    {nav.manageFeeds}
                </Link>
            </div>
        </Card>
    )
}
