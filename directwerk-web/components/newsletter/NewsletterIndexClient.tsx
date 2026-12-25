'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {useEffect, useState} from 'react'

import EmptyState from '@directwerk/ui/components/empty-state'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import type {PublicNewsletterList} from '@directwerk/api/types'

import NewsletterSubscribeForm from '@/components/newsletter/NewsletterSubscribeForm'
import {listPublicNewsletterLists} from '@/lib/api/publicApi'
import {userFacingGeneralError} from '@/lib/billing/userFacingBillingError'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'

interface NewsletterIndexClientProps {
    initialLists: PublicNewsletterList[] | null
}

export default function NewsletterIndexClient({
    initialLists,
}: NewsletterIndexClientProps): React.JSX.Element {
    const lang = useLocale()
    const {newsletter} = useDictionary()
    const config = useSiteConfig()
    const emailNotify = config.emailNotifyAvailable === true
    const [lists, setLists] = useState<PublicNewsletterList[] | null>(initialLists)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        if (initialLists !== null || !emailNotify) {
            return
        }
        let cancelled = false
        void listPublicNewsletterLists()
            .then((rows) => {
                if (!cancelled) {
                    setLists(rows)
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    // #555: localized copy only; the thrown error is transport/backend text.
                    setError(userFacingGeneralError(err, newsletter.listsLoadFailed))
                }
            })
        return () => {
            cancelled = true
        }
    }, [emailNotify, initialLists, newsletter.listsLoadFailed])

    if (!emailNotify) {
        return (
            <PageStack className="dw-page-container">
                <PageHeader title={newsletter.title} description={newsletter.inactive} />
            </PageStack>
        )
    }

    if (lists === null && error === null) {
        return (
            <PageStack className="dw-page-container">
                <PageHeader
                    title={newsletter.subscribeTitle}
                    description={newsletter.confirmHint}
                />
                <Skeleton className={style({height: 96, maxWidth: 448, width: 'full'})} />
            </PageStack>
        )
    }

    if (error !== null) {
        return (
            <PageStack className="dw-page-container">
                <PageHeader title={newsletter.title} description={error} />
            </PageStack>
        )
    }

    const rows = lists ?? []

    if (rows.length === 0) {
        return (
            <PageStack className="dw-page-container">
                <PageHeader
                    title={newsletter.title}
                    description={newsletter.noOpenListsDescription}
                />
                <EmptyState
                    title={newsletter.noListsTitle}
                    description={newsletter.noListsEmptyDescription}
                />
            </PageStack>
        )
    }

    if (rows.length === 1) {
        const list = rows[0]
        return (
            <PageStack className="dw-page-container">
                <PageHeader
                    title={list.name}
                    description={list.description?.trim() || newsletter.confirmHint}
                />
                <NewsletterSubscribeForm listSlug={list.slug} />
            </PageStack>
        )
    }

    return (
        <PageStack className="dw-page-container">
            <PageHeader
                title={newsletter.subscribeTitle}
                description={newsletter.indexDescription}
            />
            <ul className={style({display: 'grid', maxWidth: 576, gap: 12})}>
                {rows.map((list) => (
                    <li key={list.slug}>
                        <Link
                            className={style({display: 'block', borderRadius: 'lg', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', paddingX: 16, paddingY: 12, transition: 'colors'})}
                            href={localizedPath(lang, `/newsletter/${encodeURIComponent(list.slug)}`)}
                        >
                            <p className={style({fontWeight: 'medium', color: 'neutral'})}>{list.name}</p>
                            {list.description?.trim() ? (
                                <p className={style({marginTop: 4, fontSize: 'body-sm', color: 'neutral-subdued'})}>{list.description}</p>
                            ) : (
                                <p className={style({marginTop: 4, fontSize: 'body-sm', color: 'neutral-subdued'})}>{newsletter.subscribe}</p>
                            )}
                        </Link>
                    </li>
                ))}
            </ul>
        </PageStack>
    )
}
