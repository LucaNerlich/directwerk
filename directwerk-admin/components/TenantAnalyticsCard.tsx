'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {getPlatformData} from '@/lib/api/client'
import {useTenantPlatformQuery} from '@/lib/api/usePlatformQuery'
import type {PlatformBranding} from '@directwerk/api/types'

export default function TenantAnalyticsCard({tenantId}: {tenantId: string}): React.JSX.Element {
    const {
        data: branding,
        error,
        isLoading,
        reload,
    } = useTenantPlatformQuery(
        tenantId,
        () => getPlatformData<PlatformBranding>(`tenants/${tenantId}/branding`),
        {fallbackError: 'Analytics config unavailable.'},
    )

    const trackingEnabled = branding?.umamiWebsiteId != null

    return (
        <Card aria-labelledby="tenant-analytics-heading" role="region">
            <CardHeader>
                <CardTitle id="tenant-analytics-heading">Analytics (read-only)</CardTitle>
                <CardDescription>
                    Platform view of the tenant Umami configuration. Tracking
                    itself is managed in directwerk-studio under Branding.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {error ? (
                    <>
                        <Alert aria-live="polite" variant="destructive">
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                        <div className={style({marginTop: 8})}>
                            <Button onClick={() => reload()} type="button" variant="outline">
                                Retry
                            </Button>
                        </div>
                    </>
                ) : null}
                {!error && isLoading ? (
                    <>
                        <div aria-hidden="true" className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})}>
                            <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                                <Skeleton className={style({height: 16, width: 96})} />
                                <Skeleton className={style({height: 20, width: 160})} />
                            </div>
                            <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                                <Skeleton className={style({height: 16, width: 96})} />
                                <Skeleton className={style({height: 20, width: 160})} />
                            </div>
                        </div>
                        <p aria-live="polite" className={style({marginTop: 8, font: 'body-sm', color: 'neutral-subdued'})}>
                            Loading…
                        </p>
                    </>
                ) : null}
                {branding ? (
                    <dl className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: '1fr', sm: 'repeat(2, 1fr)'}}) + ' dw-dl'}>
                        <div>
                            <dt>Website ID</dt>
                            <dd>{branding.umamiWebsiteId ?? '—'}</dd>
                        </div>
                        <div>
                            <dt>Umami host</dt>
                            <dd>{branding.umamiHostUrl ?? 'Platform default'}</dd>
                        </div>
                        <div>
                            <dt>Status</dt>
                            <dd>
                                <Badge variant={trackingEnabled ? 'default' : 'outline'}>
                                    {trackingEnabled ? 'Tracking enabled' : 'Disabled'}
                                </Badge>
                            </dd>
                        </div>
                    </dl>
                ) : null}
                {branding && !trackingEnabled ? (
                    <p className={style({marginTop: 12, font: 'body-sm', color: 'neutral-subdued'})}>
                        Tracking is disabled. Tenant admins enable it in
                        directwerk-studio under Branding.
                    </p>
                ) : null}
            </CardContent>
        </Card>
    )
}
