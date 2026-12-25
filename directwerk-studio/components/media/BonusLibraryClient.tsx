'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'
import {useEffect, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import type {EntityListViewItem} from '@directwerk/ui/components/entity-list-view'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import PublicationStatusBadge from '@/components/publication/PublicationStatusBadge'
import {listDigitalPublications} from '@/lib/api/digitalPublicationsApi'
import type {DigitalPublication} from '@directwerk/api/types'

import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'

function formatBytes(
    sizeBytes: number | null,
    labels: {unknown: string; b: string; kb: string; mb: string},
): string {
    if (sizeBytes === null || sizeBytes <= 0) {
        return labels.unknown
    }
    if (sizeBytes < 1024) {
        return t(labels.b, {sizeBytes})
    }
    if (sizeBytes < 1024 * 1024) {
        return t(labels.kb, {value: (sizeBytes / 1024).toFixed(1)})
    }
    return t(labels.mb, {value: (sizeBytes / (1024 * 1024)).toFixed(1)})
}

export default function BonusLibraryClient(): React.JSX.Element {
    const dict = useDictionary()
    const b = dict.bonus
    const authRedirect = useAuthRequired()
    const [publications, setPublications] = useState<DigitalPublication[]>([])
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [reloadToken, setReloadToken] = useState(0)
    const {viewMode, setViewMode} = useListViewMode()

    useEffect(() => {
        let active = true
        setIsLoading(true)
        setErrorMessage(null)
        listDigitalPublications()
            .then((result) => {
                if (!active) {
                    return
                }
                setPublications(result)
                setIsLoading(false)
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (authRedirect(error)) return
                setErrorMessage(
                    error instanceof Error
                        ? error.message
                        : b.bonusdateienKonntenGeladen,
                )
                setIsLoading(false)
            })
        return () => {
            active = false
        }
    }, [reloadToken, authRedirect, b.bonusdateienKonntenGeladen])

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader
                    eyebrow={b.mediaEyebrow}
                    title={b.title}
                    description={b.veroeffentlichbareDokumenteAbonnentenTitel}
                />
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loading}</p>
                <div className={style({display: 'grid', gap: 16})} aria-hidden="true">
                    <Skeleton className={style({height: 80, width: 'full'})} />
                    <Skeleton className={style({height: 80, width: 'full'})} />
                </div>
            </PageStack>
        )
    }

    const sizeLabels = {
        unknown: b.groesseUnbekannt,
        b: b.b,
        kb: b.kb,
        mb: b.mb,
    }

    const items: EntityListViewItem[] = publications.map((publication) => ({
        id: publication.id,
        title: publication.title,
        href: `/bonus/${publication.id}`,
        description: `${publication.accessPolicy === 'PAID' ? dict.common.access.paid : dict.common.access.free} · ${publication.originalFilename ?? `Asset #${publication.assetId}`} · ${formatBytes(publication.sizeBytes, sizeLabels)}`,
        trailing: (
            <PublicationStatusBadge
                status={
                    publication.status === 'DRAFT'
                        ? 'DRAFT'
                        : publication.status === 'PUBLISHED'
                          ? 'PUBLISHED'
                          : 'ARCHIVED'
                }
            />
        ),
        actions: (
            <LocaleButtonLink variant="outline" href={`/bonus/${publication.id}`}>
                {dict.common.edit}
            </LocaleButtonLink>
        ),
    }))

    return (
        <PageStack>
            <PageHeader
                eyebrow={b.mediaEyebrow}
                title={b.title}
                description={b.legeDokumenteBonusInhalteSetzeFrei}
                actions={
                    <LocaleButtonLink size="lg" href={"/bonus/new"}>
                        {b.neueBonusdatei}
                    </LocaleButtonLink>
                }
            />
            {errorMessage !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{errorMessage}</AlertDescription>
                    <Button
                        className={style({marginTop: 12})}
                        onClick={() => setReloadToken((value) => value + 1)}
                        type="button"
                        variant="outline"
                    >
                        {dict.common.retry}
                    </Button>
                </Alert>
            ) : null}
            {publications.length === 0 && errorMessage === null ? (
                <EmptyState
                    title={b.keineBonusdateien}
                    description={b.ladeZuerstPdfMediathekHochDann}
                    action={
                        <div className={style({display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8})}>
                            <LocaleButtonLink href={"/bonus/new"}>
                                {b.createCta}
                            </LocaleButtonLink>
                            <LocaleButtonLink
                                variant="outline" href={"/media"}>
                                {b.toMediaLibrary}
                            </LocaleButtonLink>
                        </div>
                    }
                />
            ) : null}
            {publications.length > 0 ? (
                <section aria-labelledby="bonus-files-heading" className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                    <SectionHeader
                        id="bonus-files-heading"
                        title={t(b.bonusdateien, {'publications.length': publications.length})}
                        description={b.listDescription}
                    />
                    <EntityListSection
                        items={items}
                        onViewModeChange={setViewMode}
                        showSelection={false}
                        viewMode={viewMode}
                    />
                    <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                        {b.paidNeedRule}{' '}
                        <LocaleLink className={style({textDecoration: 'underline'})} href="/manage/products">
                            {b.digitalAssetRule}
                        </LocaleLink>{' '}
                        {b.onPackage}
                    </p>
                    <Badge variant="outline" className={style({width: 'fit'})}>
                        {b.moduleBadge}
                    </Badge>
                </section>
            ) : null}
        </PageStack>
    )
}
