import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {notFound} from 'next/navigation'

import BrandTheme from '@directwerk/ui/components/brand-theme'
import {Button} from '@directwerk/ui/components/button'
import FeatureCard from '@directwerk/ui/components/feature-card'
import AppShell from '@directwerk/ui/components/layout/app-shell'
import ListPanel, {ListPanelRow} from '@directwerk/ui/components/list-panel'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import StatCard from '@directwerk/ui/components/stat-card'

/**
 * Local visual QA for studio brand atmosphere (gradients, glass sidebar, neo panels).
 * Production returns 404 — not part of the creator workflow.
 */
export default function BrandPreviewPage(): React.JSX.Element {
    if (process.env.NODE_ENV === 'production') {
        notFound()
    }

    return (
        <BrandTheme
            className={style({minHeight: 'screen'}) + ' dw-brand'}
            primaryHex="#c45c26"
            secondaryHex="#2f5d50"
        >
            <AppShell
                brand={
                    <div className={style({display: 'flex', minWidth: 0, flexDirection: 'column', gap: 4})}>
                        <p className={style({truncate: true, fontSize: 'body-sm', fontWeight: 'bold'})}>Wellenwerk</p>
                        <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>Directwerk Studio</p>
                    </div>
                }
                footer={<p className={style({paddingX: 8, fontSize: 'ui-xs', color: 'neutral-subdued'})}>Abmelden</p>}
                navigation={
                    <nav aria-label="Vorschau" className={style({display: 'flex', flexDirection: 'column', gap: 4, paddingX: 8})}>
                        <span className={style({borderRadius: 'default', backgroundColor: 'neutral-subtle', paddingX: 12, paddingY: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                            Übersicht
                        </span>
                        <span className={style({paddingX: 12, paddingY: 8, fontSize: 'body-sm', color: 'neutral-subdued'})}>Artikel</span>
                        <span className={style({paddingX: 12, paddingY: 8, fontSize: 'body-sm', color: 'neutral-subdued'})}>Podcast</span>
                        <span className={style({paddingX: 12, paddingY: 8, fontSize: 'body-sm', color: 'neutral-subdued'})}>Medien</span>
                    </nav>
                }
                navigationTriggerLabel="Navigation öffnen"
                skipLinkLabel="Zum Inhalt springen"
            >
                <PageStack>
                    <PageHeader
                        description="Brand-Atmosphäre für das Creator-Dashboard (Glass, Soft-Neo, Token-Wash)."
                        eyebrow="Design preview"
                        title="Studio Übersicht"
                    />
                    <section className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(3, 1fr)'}})}>
                        <StatCard hint="diese Woche" label="Entwürfe" value={4} />
                        <StatCard hint="bereit" label="Episoden" value={12} />
                        <StatCard hint="aktiv" label="Abos" value={86} />
                    </section>
                    <section className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})}>
                        <FeatureCard
                            description="Artikel und Listen aus dem Artikel-Desk."
                            eyebrow="Artikel"
                            title="Artikel-Desk"
                        >
                            <Button type="button">Neuer Artikel</Button>
                        </FeatureCard>
                        <FeatureCard
                            description="Serien, Formate und Episoden."
                            eyebrow="Podcast"
                            title="Podcast-Pult"
                        >
                            <Button type="button" variant="outline">
                                Neue Episode
                            </Button>
                        </FeatureCard>
                    </section>
                    <ListPanel aria-label="Warteschlange">
                        <ListPanelRow>
                            <div>
                                <p className={style({fontWeight: 'medium'})}>Draft: Frühlingsthema</p>
                                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>Artikel · Entwurf</p>
                            </div>
                        </ListPanelRow>
                        <ListPanelRow>
                            <div>
                                <p className={style({fontWeight: 'medium'})}>Episode 42 — Schnitt</p>
                                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>Podcast · In Arbeit</p>
                            </div>
                        </ListPanelRow>
                    </ListPanel>
                </PageStack>
            </AppShell>
        </BrandTheme>
    )
}
