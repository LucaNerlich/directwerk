'use client'
import ButtonLink from '@/components/ButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {useRouter} from 'next/navigation'
import {useEffect, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import FeatureCard from '@directwerk/ui/components/feature-card'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'

import {CardGridSkeleton} from '@/components/ContentLoadingSkeleton'
import {assetTypeLabel} from '@/lib/format/content'
import {listMyDownloads} from '@/lib/api/client'
import {nextDownloadOffset} from '@/lib/downloads/paging'
import {userFacingDownloadsError} from '@/lib/billing/userFacingBillingError'
import {formatBytes} from '@directwerk/api/format/bytes'
import {isAllowedFeedUrl} from '@directwerk/api/validation/primitives'
import type {SubscriberDownload} from '@directwerk/api/types'
import {getWebClientTenantHost} from '@/lib/tenant/clientHost'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {interpolate} from '@/lib/i18n/interpolate'
import {localizedPath} from '@/lib/i18n/paths'
import {AUTH_REQUIRED} from '@directwerk/api/constants'

const PAGE_SIZE = 50

/**
 * Displays subscriber downloads and their associated package information.
 */
export default function DownloadsPage(): React.JSX.Element {
    const router = useRouter()
    const lang = useLocale()
    const {common, downloads: copy, errors, format, nav} = useDictionary()
    const tenantHost = getWebClientTenantHost()
    const [downloads, setDownloads] = useState<SubscriberDownload[]>([])
    const [hasMore, setHasMore] = useState(false)
    const [isLoadingMore, setIsLoadingMore] = useState(false)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [nextOffset, setNextOffset] = useState(0)

    useEffect(() => {
        let active = true
        listMyDownloads(0, PAGE_SIZE)
            .then((page) => {
                if (active) {
                    setDownloads(page.downloads)
                    setHasMore(page.hasMore)
                    setNextOffset(nextDownloadOffset(0, PAGE_SIZE))
                    setIsLoading(false)
                }
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (error instanceof Error && error.message === AUTH_REQUIRED) {
                    router.replace(localizedPath(lang, '/login'))
                    return
                }
                setErrorMessage(userFacingDownloadsError(error, errors))
                setIsLoading(false)
            })
        return () => {
            active = false
        }
    }, [errors, lang, router, tenantHost])

    async function loadMore(): Promise<void> {
        setIsLoadingMore(true)
        setErrorMessage(null)
        try {
            // The API pages entitlement candidates, so the cursor must advance by the page
            // size, not by the rows the gate left in this page (#review 38872a15d6d9).
            const page = await listMyDownloads(nextOffset, PAGE_SIZE)
            setDownloads((current) => [...current, ...page.downloads])
            setHasMore(page.hasMore)
            setNextOffset(nextDownloadOffset(nextOffset, PAGE_SIZE))
        } catch (error: unknown) {
            if (error instanceof Error && error.message === AUTH_REQUIRED) {
                router.replace(localizedPath(lang, '/login'))
                return
            }
            setErrorMessage(userFacingDownloadsError(error, errors))
        } finally {
            setIsLoadingMore(false)
        }
    }

    return (
        <PageStack className="dw-page-container">
            <PageHeader
                title={copy.title}
                description={copy.description}
            />
            {isLoading ? <CardGridSkeleton cards={4} columns={2} /> : null}
            {errorMessage !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
            ) : null}
            {!isLoading && errorMessage === null && downloads.length === 0 && !hasMore ? (
                <EmptyState
                    title={copy.emptyTitle}
                    description={copy.emptyDescription}
                    action={
                        <ButtonLink href={localizedPath(lang, '/pricing')}>
                            {nav.viewPlans}
                        </ButtonLink>
                    }
                />
            ) : null}
            {downloads.length > 0 ? (
                <>
                    <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                        {interpolate(hasMore ? copy.downloadsCountPartial : copy.downloadsCountAvailable, {
                            count: downloads.length,
                            noun:
                                downloads.length === 1
                                    ? copy.nounFile
                                    : copy.nounFiles,
                        })}{' '}
                        {copy.downloadsCountHint}
                    </p>
                    <ul className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})}>
                        {downloads.map((item) => {
                            const sizeLabel = formatBytes(item.sizeBytes)
                            // Signed download URLs are validated before render
                            // so a compromised record cannot turn the button
                            // into a javascript:/data: link.
                            const safeDownloadUrl = isAllowedFeedUrl(item.downloadUrl)
                                ? item.downloadUrl
                                : null
                            return (
                                <li key={item.id}>
                                    <FeatureCard
                                        description={
                                            <>
                                                {assetTypeLabel(item.assetType, format)}
                                                {item.mimeType !== null ? ` · ${item.mimeType}` : ''}
                                                {sizeLabel !== null ? ` · ${sizeLabel}` : ''}
                                            </>
                                        }
                                        title={item.title}
                                    >
                                        <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                                            {copy.unlockedGeneric}
                                        </p>
                                        {safeDownloadUrl !== null ? (
                                        <ButtonLink
                                            href={safeDownloadUrl}
                                            rel="noreferrer"
                                            size="sm"
                                            variant="outline"
                                        >
                                            {common.download}
                                        </ButtonLink>
                                        ) : (
                                            <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="alert">
                                                {copy.invalidDownloadLink}
                                            </p>
                                        )}
                                    </FeatureCard>
                                </li>
                            )
                        })}
                    </ul>
                </>
            ) : null}
            {hasMore ? (
                <div>
                    <Button
                        disabled={isLoadingMore}
                        onClick={() => void loadMore()}
                        type="button"
                        variant="outline"
                    >
                        {isLoadingMore ? common.loading : copy.loadMore}
                    </Button>
                </div>
            ) : null}
        </PageStack>
    )
}
