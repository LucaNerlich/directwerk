'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import dynamic from 'next/dynamic'
import {useCallback, useState} from 'react'

import EmptyState from '@directwerk/ui/components/empty-state'
import FeatureCard from '@directwerk/ui/components/feature-card'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import OverviewQueue from '@/components/studio/OverviewQueue'
import TenantSetupChecklist from '@/components/studio/TenantSetupChecklist'
import {t} from '@/lib/i18n/dictionary'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'

const OverviewOpsWidgets = dynamic(
    () => import('@/components/studio/OverviewOpsWidgets'),
    {ssr: false},
)

export default function OverviewPage() {
    const dict = useDictionary()
    const config = useSiteConfig()
    const desks = new Set(config.studioDesks)
    const hasDesks = desks.has('WRITE') || desks.has('PODCAST')
    const home = dict.shell.home
    const [showOps, setShowOps] = useState(false)
    const handleOpsVisibilityChange = useCallback((visible: boolean) => {
        setShowOps(visible)
    }, [])

    return (
        <PageStack>
            <PageHeader
                eyebrow={dict.meta.productName}
                title={home.headline}
                description={t(home.welcome, {tenantName: config.tenant.name})}
            />
            <TenantSetupChecklist onOpsVisibilityChange={handleOpsVisibilityChange} />
            {!hasDesks ? (
                <EmptyState title={home.noDeskTitle} description={home.noDeskDescription} />
            ) : (
                <section aria-label={dict.shell.desksAria} className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})}>
                    {desks.has('WRITE') ? (
                        <FeatureCard
                            eyebrow={home.writeDeskEyebrow}
                            description={home.writeDescription}
                            title={home.writeDesk}
                        >
                            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                                <LocaleButtonLink href={"/write/articles/new"}>
                                    {home.newArticle}
                                </LocaleButtonLink>
                                <LocaleButtonLink
                                    variant="outline" href={"/write"}>
                                    {home.writeOverview}
                                </LocaleButtonLink>
                            </div>
                        </FeatureCard>
                    ) : null}
                    {desks.has('PODCAST') ? (
                        <FeatureCard
                            eyebrow={home.podcastDesk}
                            description={home.podcastDescription}
                            title={dict.desks.podcast}
                        >
                            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                                <LocaleButtonLink href={"/podcast/episodes/new"}>
                                    {home.newEpisode}
                                </LocaleButtonLink>
                                <LocaleButtonLink
                                    variant="outline" href={"/podcast"}>
                                    {home.podcastOverview}
                                </LocaleButtonLink>
                            </div>
                        </FeatureCard>
                    ) : null}
                </section>
            )}
            {showOps ? <OverviewOpsWidgets /> : null}
            <OverviewQueue desks={config.studioDesks} />
        </PageStack>
    )
}
