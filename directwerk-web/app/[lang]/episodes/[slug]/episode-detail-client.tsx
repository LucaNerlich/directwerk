'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {usePathname} from 'next/navigation'
import {useSyncExternalStore} from 'react'

import PageHeader from '@directwerk/ui/components/page-header'
import SectionHeader from '@directwerk/ui/components/section-header'

import AccessPolicyBadge from '@/components/AccessPolicyBadge'
import CatalogMediaThumb from '@/components/CatalogMediaThumb'
import ContentMetaLine from '@/components/ContentMetaLine'
import DetailShell, {DetailLockedPanel} from '@/components/DetailShell'
import EpisodeAudioPlayer from '@/components/EpisodeAudioPlayer'
import {listMyEpisodes} from '@/lib/api/client'
import {playerTrackFromEpisode} from '@/lib/player/playerTrack'
import {renderContentHtml} from '@/lib/renderContentHtml'
import {loginHref} from '@/lib/auth/loginHref'
import {
    getAccessToken,
    subscribeToTokenStore,
} from '@/lib/auth/tokenStore'
import {fetchPublicEpisodeBySlug} from '@/lib/catalog/episodeDetail'
import {useEntitledDetail} from '@/lib/catalog/useEntitledDetail'
import type {PublicEpisode} from '@directwerk/api/types'
import {formatDuration} from '@/lib/format/content'
import {formatPublishedAt} from '@/lib/format/dateTime'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'
import {getWebClientTenantHost} from '@/lib/tenant/clientHost'

function readTokenClient(): string | null {
    return getAccessToken()
}

function readTokenServer(): string | null {
    return null
}

export default function EpisodeDetailClient({
    slug,
    initialPublicEpisode = null,
}: {
    slug: string
    /** Preloaded public episode from SSR by-slug fetch; skips the public client fetch. */
    initialPublicEpisode?: PublicEpisode | null
}): React.JSX.Element {
    const lang = useLocale()
    const pathname = usePathname()
    const {catalog, common, format} = useDictionary()
    const messages = {
        emptySlug: catalog.episodeNotFound,
        loadFailed: catalog.episodeLoadFailed,
        authRequired: catalog.episodeAuthRequired,
    }
    const tenantHost = getWebClientTenantHost()
    const accessToken = useSyncExternalStore(
        subscribeToTokenStore,
        readTokenClient,
        readTokenServer,
    )
    const isAuthenticated = accessToken !== null
    const {item: episode, status, errorMessage, retry} = useEntitledDetail<PublicEpisode>({
        slug,
        initial: initialPublicEpisode,
        isAuthenticated,
        tenantHost,
        loadPublic: () => fetchPublicEpisodeBySlug(slug),
        // Entitled metadata is still list-only (`GET /me/episodes`); stream is by-slug.
        // `/me/episodes` omits unentitled PAID episodes, so a logged-in visitor without the
        // tier must fall back to the public payload and keep the locked panel (#1021).
        loadEntitled: async () =>
            (await listMyEpisodes()).find((item) => item.slug === slug) ??
            initialPublicEpisode ??
            fetchPublicEpisodeBySlug(slug),
        messages,
    })

    const title =
        episode !== null
            ? `${episode.episodeNumber !== null ? `#${episode.episodeNumber} ` : ''}${episode.title}`
            : ''
    const playerTrack =
        episode !== null
            ? playerTrackFromEpisode(
                  episode,
                  localizedPath(
                      lang,
                      `/episodes/${encodeURIComponent(episode.slug)}`,
                  ),
              )
            : null
    const isLocked = episode !== null && episode.audioCdnUrl === null
    const hasEmptySlug = slug.length === 0

    return (
        <DetailShell
            backHref={localizedPath(lang, '/episodes')}
            backLabel={catalog.backEpisodes}
            isLoading={status === 'loading' && !hasEmptySlug}
            isAuthenticated={isAuthenticated}
            errorMessage={
                hasEmptySlug
                    ? messages.emptySlug
                    : status === 'error'
                      ? errorMessage
                      : null
            }
            onRetry={retry}
            notFound={
                status === 'not-found' && !hasEmptySlug
                    ? {
                          title: catalog.episodeUnavailableTitle,
                          description: isAuthenticated
                              ? catalog.episodeUnavailableAuth
                              : catalog.episodeUnavailableGuest,
                      }
                    : null
            }
        >
            {episode !== null ? (
                <article className={style({maxWidth: 768, display: 'flex', flexDirection: 'column', gap: 24})}>
                    <div className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 24, alignItems: {sm: 'start'}})}>
                        <CatalogMediaThumb
                            alt={episode.title}
                            priority
                            size="lg"
                            src={episode.coverImageUrl}
                        />
                        <div className={style({minWidth: 0, flexGrow: 1, flexBasis: 0})}>
                            <PageHeader
                                className={style({borderBottomWidth: 0, paddingBottom: 0})}
                                actions={
                                    <AccessPolicyBadge
                                        policy={episode.accessPolicy}
                                        isEntitled={
                                            episode.accessPolicy === 'PAID'
                                                ? !isLocked
                                                : undefined
                                        }
                                    />
                                }
                                description={
                                    <ContentMetaLine
                                        items={[
                                            episode.seriesSlug,
                                            episode.formats.length > 0
                                                ? episode.formats
                                                      .map((format) => format.name)
                                                      .join(', ')
                                                : null,
                                            formatPublishedAt(episode.publishedAt, lang, format),
                                            formatDuration(episode.durationSeconds),
                                        ]}
                                    />
                                }
                                title={title}
                            />
                        </div>
                    </div>
                    <section className={style({display: 'flex', flexDirection: 'column', gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 20})}>
                        <SectionHeader title={common.player} />
                        {playerTrack !== null ? (
                            <EpisodeAudioPlayer track={playerTrack} />
                        ) : episode.accessPolicy === 'PAID' ? (
                            <DetailLockedPanel
                                title={catalog.lockedEpisodeTitle}
                                description={
                                    isAuthenticated ? (
                                        catalog.lockedEpisodeDescAuth
                                    ) : (
                                        <>
                                            {catalog.lockedEpisodeDescGuestBefore}
                                            <Link href={loginHref(lang, pathname)}>
                                                {catalog.lockedEpisodeLoginLink}
                                            </Link>
                                            {catalog.lockedEpisodeDescGuestAfter}
                                        </>
                                    )
                                }
                                isAuthenticated={isAuthenticated}
                            />
                        ) : (
                            <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                                {catalog.noPublicAudioUrl}
                            </p>
                        )}
                    </section>

                    {episode.description !== null && episode.description.length > 0 ? (
                        <div
                            className="content-prose"
                            // TipTap stores HTML; MCP/Markdown may store CommonMark.
                            // renderContentHtml converts when needed, then sanitizes.
                            dangerouslySetInnerHTML={{__html: renderContentHtml(episode.description)}}
                        />
                    ) : null}
                </article>
            ) : null}
        </DetailShell>
    )
}
