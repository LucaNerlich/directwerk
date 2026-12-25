'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'

import CopyUrlButton from '@/components/CopyUrlButton'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'

export type PublicFeedKind = 'podcast' | 'articles'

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
        <section
            aria-label={common.subscribeFeedAria}
            className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 8, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', paddingX: 16, paddingY: 12, fontSize: 'body-sm', boxShadow: 'elevated'})}
        >
            <span className={style({fontWeight: 'medium'})}>{catalog.publicFeedTitle}</span>
            <span
                className={style({minWidth: 0, flexGrow: 1, flexBasis: 0, truncate: true, fontFamily: 'code', fontSize: 'ui-xs', color: 'neutral-subdued'})}
                title={publicFeedUrl}
            >
                {publicFeedUrl}
            </span>
            <span className="sr-only">{label}</span>
            <CopyUrlButton context={label} url={publicFeedUrl} />
            <Link
                className={style({fontWeight: 'medium'})}
                href={localizedPath(lang, '/feeds')}
            >
                {nav.manageFeeds}
            </Link>
        </section>
    )
}
