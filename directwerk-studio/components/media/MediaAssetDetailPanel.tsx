'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useEffect, useState} from 'react'

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {getMediaReferences} from '@/lib/api/mediaApi'
import {assetTypeLabel, mediaStatusLabel, visibilityLabel} from '@/lib/subscription/displayLabels'
import {formatBytes} from '@directwerk/api/format/bytes'
import type {MediaAsset, MediaAssetReference} from '@directwerk/api/types'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@directwerk/ui/components/sheet'

function studioHrefForReference(ref: MediaAssetReference): string | null {
    switch (ref.kind) {
        case 'EPISODE_AUDIO':
        case 'EPISODE_COVER':
        case 'MEDIA_EPISODE_LINK':
            return `/podcast/episodes/${ref.id}`
        case 'SERIES_COVER':
            return `/podcast/series/${ref.id}`
        case 'FORMAT_COVER':
            return `/podcast/formats/${ref.id}`
        case 'ARTICLE_HERO':
            return `/write/articles/${ref.id}`
        case 'DIGITAL_PUBLICATION':
            return `/bonus/${ref.id}`
        default:
            return null
    }
}

function kindLabel(kind: string, dict: ReturnType<typeof useDictionary>['media']): string {
    switch (kind) {
        case 'EPISODE_AUDIO':
            return dict.referenzEpisodeAudio
        case 'EPISODE_COVER':
            return dict.referenzEpisodeCover
        case 'SERIES_COVER':
            return dict.referenzSeriesCover
        case 'FORMAT_COVER':
            return dict.referenzFormatCover
        case 'ARTICLE_HERO':
            return dict.referenzArticleHero
        case 'DIGITAL_PUBLICATION':
            return dict.referenzDigitalPublication
        case 'MEDIA_EPISODE_LINK':
            return dict.referenzMediaEpisodeLink
        default:
            return kind
    }
}

interface MediaAssetDetailPanelProps {
    asset: MediaAsset | null
    open: boolean
    onOpenChange: (open: boolean) => void
}

export default function MediaAssetDetailPanel({
    asset,
    open,
    onOpenChange,
}: MediaAssetDetailPanelProps): React.JSX.Element {
    const dict = useDictionary()
    const authRedirect = useAuthRequired()
    const [references, setReferences] = useState<MediaAssetReference[] | null>(null)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(false)

    const assetId = asset?.id

    useEffect(() => {
        if (!open || assetId === undefined) {
            return
        }
        let cancelled = false
        setIsLoading(true)
        setErrorMessage(null)
        setReferences(null)
        void getMediaReferences(assetId)
            .then((rows) => {
                if (!cancelled) {
                    setReferences(rows)
                }
            })
            .catch((error: unknown) => {
                if (cancelled) {
                    return
                }
                if (authRedirect(error)) {
                    return
                }
                setErrorMessage(
                    error instanceof Error
                        ? error.message
                        : dict.media.referenzenKonnteNichtGeladen,
                )
                // Keep references null so the unused empty state does not render with the alert.
            })
            .finally(() => {
                if (!cancelled) {
                    setIsLoading(false)
                }
            })
        return () => {
            cancelled = true
        }
    }, [open, assetId, authRedirect, dict.media.referenzenKonnteNichtGeladen])

    const title =
        asset !== null
            ? (asset.originalFilename ?? `Asset #${asset.id}`)
            : dict.media.dateidetails

    return (
        <Sheet onOpenChange={onOpenChange} open={open}>
            <SheetContent
                className={style({width: 'full', overflowY: 'auto', maxWidth: {sm: 512}})}
                closeLabel={dict.media.schliessen}
                side="right"
            >
                <SheetHeader>
                    <SheetTitle>{title}</SheetTitle>
                    <SheetDescription>{dict.media.dateidetailsBeschreibung}</SheetDescription>
                </SheetHeader>

                <div className={style({display: 'flex', flexDirection: 'column', gap: 16, paddingX: 16})}>
                    {asset !== null ? (
                        <dl className={style({display: 'grid', gap: 8, fontSize: 'body-sm'})}>
                            <div className={style({display: 'flex', justifyContent: 'space-between', gap: 16})}>
                                <dt className={style({color: 'neutral-subdued'})}>{dict.media.referenzMetaTyp}</dt>
                                <dd>{assetTypeLabel(asset.assetType)}</dd>
                            </div>
                            <div className={style({display: 'flex', justifyContent: 'space-between', gap: 16})}>
                                <dt className={style({color: 'neutral-subdued'})}>{dict.media.referenzMetaStatus}</dt>
                                <dd>{mediaStatusLabel(asset.status)}</dd>
                            </div>
                            <div className={style({display: 'flex', justifyContent: 'space-between', gap: 16})}>
                                <dt className={style({color: 'neutral-subdued'})}>{dict.media.referenzMetaSichtbarkeit}</dt>
                                <dd>{visibilityLabel(asset.visibility)}</dd>
                            </div>
                            <div className={style({display: 'flex', justifyContent: 'space-between', gap: 16})}>
                                <dt className={style({color: 'neutral-subdued'})}>{dict.media.referenzMetaGroesse}</dt>
                                <dd>{formatBytes(asset.sizeBytes) ?? '—'}</dd>
                            </div>
                        </dl>
                    ) : null}

                    <section aria-labelledby="media-references-heading" className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                        <h3 className={style({fontSize: 'body-sm', fontWeight: 'medium'})} id="media-references-heading">
                            {dict.media.verwendungen}
                        </h3>
                        {isLoading ? (
                            <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">
                                {dict.media.referenzenWerdenGeladen}
                            </p>
                        ) : null}
                        {errorMessage !== null ? (
                            <p className={style({fontSize: 'body-sm', color: 'negative'})} role="alert">
                                {errorMessage}
                            </p>
                        ) : null}
                        {!isLoading && references !== null && references.length === 0 ? (
                            <div className={style({borderRadius: 'default', borderWidth: 1, borderStyle: 'dashed', borderColor: 'gray-300', paddingX: 12, paddingY: 16, fontSize: 'body-sm'})}>
                                <p className={style({fontWeight: 'medium'})}>{dict.media.keineVerwendungen}</p>
                                <p className={style({marginTop: 4, color: 'neutral-subdued'})}>
                                    {dict.media.keineVerwendungenHinweis}
                                </p>
                            </div>
                        ) : null}
                        {!isLoading && references !== null && references.length > 0 ? (
                            <ul className={style({borderRadius: 'default', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300'})}>
                                {references.map((ref) => {
                                    const href = studioHrefForReference(ref)
                                    return (
                                        <li
                                            className={style({display: 'flex', alignItems: 'start', justifyContent: 'space-between', gap: 12, paddingX: 12, paddingY: 8})}
                                            key={`${ref.kind}-${ref.id}`}
                                        >
                                            <div className={style({minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4})}>
                                                <Badge variant="outline">
                                                    {kindLabel(ref.kind, dict.media)}
                                                </Badge>
                                                {href !== null ? (
                                                    <LocaleLink
                                                        className={style({display: 'block', truncate: true, fontSize: 'body-sm', fontWeight: 'medium'})}
                                                        href={href}
                                                    >
                                                        {ref.title || `#${ref.id}`}
                                                    </LocaleLink>
                                                ) : (
                                                    <p className={style({truncate: true, fontSize: 'body-sm', fontWeight: 'medium'})}>
                                                        {ref.title || `#${ref.id}`}
                                                    </p>
                                                )}
                                            </div>
                                        </li>
                                    )
                                })}
                            </ul>
                        ) : null}
                        <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                            {dict.media.referenzenHtmlHinweis}
                        </p>
                    </section>
                </div>

                <SheetFooter>
                    <Button onClick={() => onOpenChange(false)} type="button" variant="outline">
                        {dict.media.schliessen}
                    </Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    )
}
