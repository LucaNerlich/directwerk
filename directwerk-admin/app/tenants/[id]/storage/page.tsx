'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {use, useEffect, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {LinkButton} from '@react-spectrum/s2/LinkButton'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import EmptyState from '@directwerk/ui/components/empty-state'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import ResponsiveTable from '@directwerk/ui/components/responsive-table'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@directwerk/ui/components/table'

import AdminBreadcrumbs from '@/components/AdminBreadcrumbs'
import {AdminLoadingText, TableSkeleton} from '@/components/AdminLoading'
import TenantStorageUploadForm from '@/components/TenantStorageUploadForm'
import {deletePlatformData, getPlatformData} from '@/lib/api/client'
import {useTenantPlatformQuery} from '@/lib/api/usePlatformQuery'
import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {formatBytes} from '@directwerk/api/format/bytes'
import {formatTimestamp} from '@directwerk/api/format/datetime'
import {
    ASSET_STATUSES,
    ASSET_TYPES,
    type MediaAsset,
    type Tenant,
    type TenantDetailResponse,
    type TenantMediaList,
    type TenantMediaQuery,
} from '@directwerk/api/types'

interface TenantStoragePageProps {
    params: Promise<{id: string}>
}

const DEFAULT_QUERY: TenantMediaQuery = {
    limit: 50,
}

interface StorageData {
    tenant: Tenant
    assets: MediaAsset[]
    publicCdnBaseUrl: string | null
}

/**
 * Builds the API path for retrieving a tenant's media assets.
 *
 * @param tenantId - The tenant whose media assets are requested
 * @param query - Optional media filters and result limit
 * @returns The tenant media API path with applicable query parameters
 */
function buildMediaPath(tenantId: string, query: TenantMediaQuery): string {
    const params = new URLSearchParams()

    if (query.assetType) {
        params.set('assetType', query.assetType)
    }

    if (query.status) {
        params.set('status', query.status)
    }

    if (query.limit !== undefined) {
        params.set('limit', String(query.limit))
    }

    const queryString = params.toString()
    return queryString.length > 0
        ? `tenants/${tenantId}/media?${queryString}`
        : `tenants/${tenantId}/media`
}

/**
 * Prefer API `cdnUrl`; otherwise derive from public CDN origin + public s3 key.
 */
function resolveCdnUrl(
    asset: MediaAsset,
    publicCdnBaseUrl: string | null
): string | null {
    let candidate: string | null = null

    if (typeof asset.cdnUrl === 'string' && asset.cdnUrl.length > 0) {
        candidate = asset.cdnUrl
    } else if (
        asset.visibility === 'PUBLIC' &&
        asset.status === 'READY' &&
        asset.s3Key.includes('/public/') &&
        publicCdnBaseUrl
    ) {
        const base = publicCdnBaseUrl.replace(/\/+$/, '')
        const key = asset.s3Key.replace(/^\/+/, '')
        candidate = `${base}/${key}`
    }

    if (candidate === null) {
        return null
    }

    try {
        return new URL(candidate).protocol === 'https:' ? candidate : null
    } catch {
        return null
    }
}

export default function TenantStoragePage({params}: TenantStoragePageProps) {
    const {id} = use(params)
    const isValidId = /^\d+$/.test(id)
    const authRedirect = useAuthRequired()
    const [tenant, setTenant] = useState<Tenant | null>(null)
    const [assets, setAssets] = useState<MediaAsset[] | null>(null)
    const [publicCdnBaseUrl, setPublicCdnBaseUrl] = useState<string | null>(
        null
    )
    const [query, setQuery] = useState<TenantMediaQuery>(DEFAULT_QUERY)
    const [actionError, setActionError] = useState<string | null>(null)
    const [hasLoaded, setHasLoaded] = useState(false)
    const [deletingAssetId, setDeletingAssetId] = useState<number | null>(null)

    const {assetType, status, limit} = query

    const {
        data,
        error: queryError,
        reload: loadStorage,
    } = useTenantPlatformQuery<StorageData>(
        id,
        async () => {
            const [nextTenant, media] = await Promise.all([
                getPlatformData<TenantDetailResponse>(`tenants/${id}`),
                getPlatformData<TenantMediaList>(buildMediaPath(id, query)),
            ])
            return {
                // Issue #343: the endpoint returns a detail envelope, not a bare Tenant — the
                // page rendered 'Media for undefined' because it read tenant.name off the wrapper.
                tenant: nextTenant.tenant,
                assets: media.content,
                publicCdnBaseUrl:
                    typeof media.publicCdnBaseUrl === 'string' &&
                    media.publicCdnBaseUrl.length > 0
                        ? media.publicCdnBaseUrl
                        : null,
            }
        },
        {
            fallbackError: 'Could not load tenant storage.',
            enabled: isValidId,
            queryKey: `tenant-storage:${id}:${assetType ?? ''}:${status ?? ''}:${limit ?? ''}`,
        },
    )

    useEffect(() => {
        if (data !== null) {
            setTenant(data.tenant)
            setAssets(data.assets)
            setPublicCdnBaseUrl(data.publicCdnBaseUrl)
            setHasLoaded(true)
            return
        }
        if (queryError !== null) {
            setTenant(null)
            setAssets(null)
            setPublicCdnBaseUrl(null)
            setHasLoaded(true)
        }
    }, [data, queryError])

    const error = isValidId
        ? actionError ?? queryError
        : 'Invalid tenant identifier.'

    const hasActiveFilters =
        assetType !== undefined || status !== undefined || limit !== DEFAULT_QUERY.limit

    function resetFilters(): void {
        setActionError(null)
        setQuery(DEFAULT_QUERY)
    }

    const totalBytes = (assets ?? []).reduce(
        (sum, asset) => sum + (asset.sizeBytes ?? 0),
        0,
    )

    function retryLoadStorage(): void {
        setActionError(null)
        loadStorage()
    }

    function applyFilters(formData: FormData): void {
        const assetTypeRaw = String(formData.get('assetType') ?? '').trim()
        const statusRaw = String(formData.get('status') ?? '').trim()
        const limitRaw = String(formData.get('limit') ?? '').trim()

        const nextQuery: TenantMediaQuery = {}

        if (assetTypeRaw) {
            if (
                !ASSET_TYPES.includes(
                    assetTypeRaw as (typeof ASSET_TYPES)[number]
                )
            ) {
                setActionError('Choose a valid asset type.')
                return
            }
            nextQuery.assetType = assetTypeRaw as (typeof ASSET_TYPES)[number]
        }

        if (statusRaw) {
            if (
                !ASSET_STATUSES.includes(
                    statusRaw as (typeof ASSET_STATUSES)[number]
                )
            ) {
                setActionError('Choose a valid asset status.')
                return
            }
            nextQuery.status = statusRaw as (typeof ASSET_STATUSES)[number]
        }

        const parsedLimit = limitRaw ? Number(limitRaw) : 50
        if (
            !Number.isSafeInteger(parsedLimit) ||
            parsedLimit < 1 ||
            parsedLimit > 100
        ) {
            setActionError('Limit must be between 1 and 100.')
            return
        }
        nextQuery.limit = parsedLimit

        setActionError(null)
        setQuery(nextQuery)
    }

    async function handleDeleteAsset(asset: MediaAsset): Promise<void> {
        if (
            asset.status === 'ARCHIVED' ||
            asset.status === 'PENDING_DELETE' ||
            deletingAssetId !== null
        ) {
            return
        }

        const label = asset.originalFilename ?? `asset #${asset.id}`
        const confirmed = window.confirm(
            `Queue permanent delete for "${label}"? The file will be removed from storage and cannot be restored.`
        )
        if (!confirmed) {
            return
        }

        setDeletingAssetId(asset.id)
        setActionError(null)

        try {
            const queued = await deletePlatformData<MediaAsset>(
                `tenants/${id}/media/${asset.id}`
            )
            setAssets((current) =>
                current
                    ? current.map((row) =>
                          row.id === asset.id
                              ? {
                                    ...row,
                                    ...queued,
                                    status: queued.status ?? 'PENDING_DELETE',
                                    cdnUrl: null,
                                }
                              : row
                      )
                    : current
            )
        } catch (requestError: unknown) {
            if (authRedirect(requestError)) {
                return
            }
            setActionError('Could not queue media asset deletion.')
        } finally {
            setDeletingAssetId(null)
        }
    }

    return (
        <PageStack>
                <AdminBreadcrumbs
                    items={[
                        {href: '/tenants', label: 'Tenants'},
                        {href: `/tenants/${id}`, label: tenant?.name ?? `Tenant ${id}`},
                        {label: 'Storage'},
                    ]}
                />

                {error ? (
                    <>
                        <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
                        <div>
                            <Button onClick={retryLoadStorage} type="button" variant="outline">
                                Retry
                            </Button>
                        </div>
                    </>
                ) : null}
                {!error && !hasLoaded ? (
                    <>
                        <TableSkeleton rows={6} />
                        <AdminLoadingText text="Loading tenant storage…" />
                    </>
                ) : null}

                {tenant ? (
                    <>
                        <PageHeader
                            actions={<LinkButton href={`/tenants/${id}`} variant="secondary">Tenant details</LinkButton>}
                            description={`Media for ${tenant.slug} — list, test-upload, and queue permanent deletes.`}
                            eyebrow="Tenant storage"
                            title={tenant.name}
                        />
                        <p className={style({maxWidth: 896, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                            Deletes are queued (S3 remove + CDN purge via
                            background jobs; rows tombstone as ARCHIVED when
                            done). Tenant EDITOR / TENANT_ADMIN use studio for
                            day-to-day uploads; USER-scoped deletes require
                            ownership (or TENANT_ADMIN).
                        </p>

                        {assets ? (
                            <section aria-label="Storage usage" className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', sm: 'repeat(3, 1fr)'}})}>
                                <div className={style({borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 16, boxShadow: 'elevated'})}>
                                    <p className={style({fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                                        Assets
                                    </p>
                                    <p className={style({marginTop: 4, fontSize: 'title-2xl', fontWeight: 'bold'})}>
                                        {assets.length}
                                    </p>
                                </div>
                                <div className={style({borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 16, boxShadow: 'elevated'})}>
                                    <p className={style({fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                                        Displayed asset data
                                    </p>
                                    <p className={style({marginTop: 4, fontSize: 'title-2xl', fontWeight: 'bold'})}>
                                        {formatBytes(totalBytes) ?? '—'}
                                    </p>
                                </div>
                                <div className={style({borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 16, boxShadow: 'elevated'})}>
                                    <p className={style({fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                                        Queued deletes
                                    </p>
                                    <p className={style({marginTop: 4, fontSize: 'title-2xl', fontWeight: 'bold'})}>
                                        {assets.filter((asset) => asset.status === 'PENDING_DELETE').length}
                                    </p>
                                </div>
                            </section>
                        ) : null}

                        <TenantStorageUploadForm
                            onUploaded={(uploaded) => {
                                if (uploaded) {
                                    setAssets((current) => {
                                        if (!current) {
                                            return [uploaded]
                                        }
                                        const without = current.filter(
                                            (asset) => asset.id !== uploaded.id
                                        )
                                        return [uploaded, ...without]
                                    })
                                }
                                loadStorage()
                            }}
                            tenantId={id}
                        />

                        <SectionHeader
                            description={assets && assets.length > 0 ? `${assets.length} asset${assets.length === 1 ? '' : 's'} shown.` : undefined}
                            title="Assets"
                        />

                        <Card>
                            <CardHeader>
                                <CardTitle>Filter assets</CardTitle>
                                <CardDescription>
                                    Narrow by type or lifecycle status.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                        <form
                            className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)'}})}
                            key={`${query.assetType ?? ''}-${query.status ?? ''}-${query.limit ?? ''}`}
                            onSubmit={(event) => {
                                event.preventDefault()
                                applyFilters(new FormData(event.currentTarget))
                            }}
                        >
                            <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                                <Label htmlFor="asset-type-filter">Type</Label>
                                <select className="dw-select"
                                    
                                    defaultValue={query.assetType ?? ''}
                                    id="asset-type-filter"
                                    name="assetType"
                                >
                                    <option value="">All</option>
                                    {ASSET_TYPES.map((typeOption) => (
                                        <option key={typeOption} value={typeOption}>
                                            {typeOption}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                                <Label htmlFor="asset-status-filter">Status</Label>
                                <select className="dw-select"
                                    
                                    defaultValue={query.status ?? ''}
                                    id="asset-status-filter"
                                    name="status"
                                >
                                    <option value="">All</option>
                                    {ASSET_STATUSES.map((statusOption) => (
                                        <option key={statusOption} value={statusOption}>
                                            {statusOption}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                                <Label htmlFor="asset-limit-filter">Limit</Label>
                                <Input
                                    defaultValue={query.limit ?? 50}
                                    id="asset-limit-filter"
                                    max={100}
                                    min={1}
                                    name="limit"
                                    type="number"
                                />
                            </div>
                            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8, alignSelf: 'end'})}>
                                <Button type="submit">Apply</Button>
                                {hasActiveFilters ? (
                                    <Button onClick={resetFilters} type="button" variant="outline">
                                        Reset
                                    </Button>
                                ) : null}
                            </div>
                        </form>
                            </CardContent>
                        </Card>

                        {assets && assets.length > 0 ? (
                            <ResponsiveTable label="Media assets">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead scope="col">ID</TableHead>
                                        <TableHead scope="col">Filename</TableHead>
                                        <TableHead scope="col">Type</TableHead>
                                        <TableHead scope="col">Status</TableHead>
                                        <TableHead scope="col">Visibility</TableHead>
                                        <TableHead scope="col">Scope</TableHead>
                                        <TableHead scope="col">Owner</TableHead>
                                        <TableHead scope="col">CDN</TableHead>
                                        <TableHead scope="col">Size</TableHead>
                                        <TableHead scope="col">S3 key</TableHead>
                                        <TableHead scope="col">Created</TableHead>
                                        <TableHead scope="col">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {assets.map((asset) => (
                                        <TableRow
                                            
                                            key={asset.id}
                                        >
                                            <TableCell>{asset.id}</TableCell>
                                            <TableCell>
                                                {asset.originalFilename ?? '—'}
                                            </TableCell>
                                            <TableCell>{asset.assetType}</TableCell>
                                            <TableCell>
                                                <Badge variant="outline">{asset.status ===
                                                'PENDING_DELETE'
                                                    ? 'Queued for deletion'
                                                    : asset.status}</Badge>
                                            </TableCell>
                                            <TableCell>{asset.visibility}</TableCell>
                                            <TableCell>{asset.scope}</TableCell>
                                            <TableCell>
                                                {asset.ownerUserId ?? '—'}
                                            </TableCell>
                                            <TableCell>
                                                {(() => {
                                                    const cdnUrl = resolveCdnUrl(
                                                        asset,
                                                        publicCdnBaseUrl
                                                    )
                                                    if (cdnUrl) {
                                                        return (
                                                            <a
                                                                href={cdnUrl}
                                                                rel="noopener noreferrer"
                                                                title={cdnUrl}
                                                                target="_blank"
                                                            >
                                                                <code>{cdnUrl}</code>
                                                            </a>
                                                        )
                                                    }
                                                    if (
                                                        asset.visibility ===
                                                            'PUBLIC' &&
                                                        asset.status === 'READY'
                                                    ) {
                                                        return (
                                                            <span title="Public READY assets should include a CDN URL — check Directwerk public-cdn-base-url and redeploy if missing.">
                                                                missing
                                                            </span>
                                                        )
                                                    }
                                                    return '—'
                                                })()}
                                            </TableCell>
                                            <TableCell>
                                                {formatBytes(asset.sizeBytes) ?? '—'}
                                            </TableCell>
                                            <TableCell>
                                                <code>{asset.s3Key}</code>
                                            </TableCell>
                                            <TableCell>
                                                {formatTimestamp(asset.createdAt)}
                                            </TableCell>
                                            <TableCell>
                                                <Button
                                                    disabled={
                                                        asset.status ===
                                                            'ARCHIVED' ||
                                                        asset.status ===
                                                            'PENDING_DELETE' ||
                                                        deletingAssetId !== null
                                                    }
                                                    onClick={() => {
                                                        void handleDeleteAsset(
                                                            asset
                                                        )
                                                    }}
                                                    type="button"
                                                    variant="destructive"
                                                >
                                                    {deletingAssetId ===
                                                    asset.id
                                                        ? 'Queuing…'
                                                        : asset.status ===
                                                            'PENDING_DELETE'
                                                          ? 'Queued'
                                                          : 'Delete'}
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                            </ResponsiveTable>
                        ) : null}

                        {assets && assets.length === 0 ? (
                            <EmptyState
                                description={
                                    hasActiveFilters
                                        ? 'Try a different type or status.'
                                        : 'Upload the first asset with the test form above.'
                                }
                                title="No media assets for this tenant"
                            />
                        ) : null}
                    </>
                ) : null}
        </PageStack>
    )
}
