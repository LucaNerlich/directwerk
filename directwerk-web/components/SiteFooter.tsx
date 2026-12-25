'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'

import {useSubscriberAuth} from '@/lib/auth/useSubscriberAuth'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'

export default function SiteFooter(): React.JSX.Element {
    const config = useSiteConfig()
    const {isAuthenticated} = useSubscriberAuth()
    const lang = useLocale()
    const dictionary = useDictionary()
    const href = (path: string) => localizedPath(lang, path)
    const name = config.branding.siteTitle ?? config.tenant.name
    const showPodcast = config.enabledModules.includes('PODCAST')
    const showArticles =
        config.enabledModules.includes('DIGITAL_CONTENT') || showPodcast
    const showPricing = config.enabledModules.includes('SUBSCRIPTION')
    const showFeeds =
        config.enabledModules.includes('PODCAST_RSS') ||
        config.enabledModules.includes('ARTICLE_RSS')
    // Downloads is a BONUS_CONTENT surface (see SiteHeader and MeDownloadsController).
    const showDownloads = config.enabledModules.includes('BONUS_CONTENT')

    return (
        <footer className={style({marginTop: 64, borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'}) + ' dw-web-shell-footer'}>
            <div className={style({display: 'flex', flexDirection: 'column', gap: 24, paddingY: 32, fontSize: 'body-sm', color: 'neutral-subdued'}) + ' dw-page-container'}>
                <div className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 16, alignItems: {sm: 'start'}, justifyContent: {sm: 'space-between'}})}>
                    <div className={style({display: 'flex', flexDirection: 'column', gap: 4})}>
                        <p className={style({fontWeight: 'medium', color: 'neutral'})}>{name}</p>
                        <p>
                            {isAuthenticated
                                ? dictionary.footer.authenticatedHint
                                : dictionary.footer.guestHint}
                        </p>
                    </div>
                    <nav
                        aria-label={dictionary.nav.footerNav}
                        className={style({display: 'flex', flexWrap: 'wrap', columnGap: 16, rowGap: 8})}
                    >
                        {showPodcast ? (
                            <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/episodes')}>
                                {dictionary.nav.podcast}
                            </Link>
                        ) : null}
                        {showArticles ? (
                            <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/articles')}>
                                {dictionary.nav.articles}
                            </Link>
                        ) : null}
                        {config.emailNotifyAvailable ? (
                            <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/newsletter')}>
                                {dictionary.nav.newsletter}
                            </Link>
                        ) : null}
                        {showPricing ? (
                            <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/pricing')}>
                                {dictionary.nav.pricing}
                            </Link>
                        ) : null}
                        {showFeeds ? (
                            <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/feeds')}>
                                {dictionary.nav.feeds}
                            </Link>
                        ) : null}
                        {showDownloads && isAuthenticated ? (
                            <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/downloads')}>
                                {dictionary.nav.downloads}
                            </Link>
                        ) : null}
                        <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/account')}>
                            {isAuthenticated ? dictionary.nav.myAccount : dictionary.nav.account}
                        </Link>
                        <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/imprint')}>
                            {dictionary.nav.imprint}
                        </Link>
                        <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/privacy')}>
                            {dictionary.nav.privacy}
                        </Link>
                        {!isAuthenticated ? (
                            <>
                                <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/login')}>
                                    {dictionary.nav.login}
                                </Link>
                                <Link className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'})} href={href('/register')}>
                                    {dictionary.nav.register}
                                </Link>
                            </>
                        ) : null}
                    </nav>
                </div>
            </div>
        </footer>
    )
}
