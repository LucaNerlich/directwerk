'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {use, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {LinkButton} from '@react-spectrum/s2/LinkButton'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import {
    EntityListView,
    type EntityListViewItem,
} from '@directwerk/ui/components/entity-list-view'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'

import AdminBreadcrumbs from '@/components/AdminBreadcrumbs'
import {AdminLoadingText, FormSkeleton, TableSkeleton} from '@/components/AdminLoading'

import DomainForceVerifyForm from '@/components/DomainForceVerifyForm'
import InviteTenantUserForm from '@/components/InviteTenantUserForm'
import TenantAnalyticsCard from '@/components/TenantAnalyticsCard'
import TenantEditForm from '@/components/TenantEditForm'
import TenantUploadLimitsForm from '@/components/TenantUploadLimitsForm'
import TenantModulesPanel from '@/components/TenantModulesPanel'
import TenantProductsPanel from '@/components/TenantProductsPanel'
import TenantSessionPanel from '@/components/TenantSessionPanel'
import TenantUserActions from '@/components/TenantUserActions'
import {getMembersEffectiveRights, getPlatformData, getPlatformTenantUsersPage, postPlatformData} from '@/lib/api/client'
import {useTenantPlatformQuery, usePlatformQuery} from '@/lib/api/usePlatformQuery'
import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {REQUEST_FAILED} from '@directwerk/api/constants'
import type {DirectoryListPage, EffectiveRights, TenantDetail, TenantDetailResponse, TenantUser} from '@directwerk/api/types'

const MEMBER_PAGE_SIZE = 50

interface TenantPageProps {
    params: Promise<{id: string}>
}

interface TenantPageData {
    tenant: TenantDetail
    episodeCount: number
    subscriberCount: number
}

export default function TenantPage({params}: TenantPageProps) {
    const {id} = use(params)
    const isValidId = /^\d+$/.test(id)
    const authRedirect = useAuthRequired()
    const [lifecycleError, setLifecycleError] = useState<string | null>(null)
    const [lifecycleStatus, setLifecycleStatus] = useState<string | null>(null)
    const [lifecycleBusy, setLifecycleBusy] = useState(false)
    const [tenantSessionKey, setTenantSessionKey] = useState(0)
    const [memberPage, setMemberPage] = useState(0)

    const {
        data,
        error: queryError,
        isLoading,
        reload: loadTenantData,
        setData,
    } = useTenantPlatformQuery<TenantPageData>(
        id,
        async () => {
            const tenantResponse = await getPlatformData<TenantDetailResponse>(`tenants/${id}`)
            return {
                tenant: tenantResponse.tenant,
                episodeCount: tenantResponse.episodeCount,
                subscriberCount: tenantResponse.subscriberCount,
            }
        },
        {
            fallbackError: 'Could not load tenant details.',
            enabled: isValidId,
            queryKey: `tenant:${id}`,
        },
    )

    // The member page has its own query so paging it does not refetch the tenant detail or
    // unmount the rest of the page (#1255).
    const {
        data: membersPage,
        error: membersError,
        isLoading: membersLoading,
        reload: loadMembers,
    } = usePlatformQuery(
        () => getPlatformTenantUsersPage(id, memberPage, MEMBER_PAGE_SIZE),
        {
            fallbackError: 'Could not load tenant members.',
            enabled: isValidId,
            queryKey: `tenant:${id}:members:${memberPage}`,
        },
    )
    const users = membersPage?.content ?? []
    const totalMembers = membersPage?.totalElements ?? 0

    const error = isValidId ? queryError : 'Invalid tenant identifier.'

    // Read-only RBAC overview (issue #148): resolve restriction summaries for
    // editors; failures stay silent per row.
    const editors = users.filter((user) => user.roles.includes('EDITOR'))
    const editorIds = editors.map((user) => user.userId).join(',')

    const {data: rightsByUser} = usePlatformQuery(
        async () => {
            // #345: one batched request for every editor instead of one round trip each. A failure
            // now marks the whole panel unavailable rather than a subset of rows, which is what the
            // 'Rights: unavailable' state is for.
            try {
                const rights = await getMembersEffectiveRights(
                    id,
                    editors.map((user) => user.userId),
                )
                return Object.fromEntries(
                    rights.map((entry) => [entry.userId, entry]),
                ) as Record<number, EffectiveRights | null>
            } catch {
                return Object.fromEntries(
                    editors.map((user) => [user.userId, null]),
                ) as Record<number, EffectiveRights | null>
            }
        },
        {
            fallbackError: 'Rights unavailable.',
            enabled: isValidId && editors.length > 0,
            queryKey: `tenant-rights:${id}:${editorIds}`,
        },
    )

    async function runLifecycle(
        path: string,
        successMessage: string
    ): Promise<void> {
        setLifecycleBusy(true)
        setLifecycleError(null)
        setLifecycleStatus(null)

        try {
            const tenantResponse = await postPlatformData<TenantDetail>(path, {})
            setData((current) =>
                current
                    ? {
                          ...current,
                          tenant: tenantResponse,
                      }
                    : current
            )
            setLifecycleStatus(successMessage)
        } catch (requestError: unknown) {
            if (authRedirect(requestError)) {
                return
            }

            if (
                requestError instanceof Error &&
                requestError.message === REQUEST_FAILED
            ) {
                setLifecycleError(
                    'Lifecycle update failed. Try again later.'
                )
                return
            }

            setLifecycleError('Lifecycle update is unavailable.')
        } finally {
            setLifecycleBusy(false)
        }
    }

    function rightsSummary(user: TenantUser): string {
        if (!user.roles.includes('EDITOR')) {
            // Reader memberships (self-registration) have no editor restrictions to audit;
            // calling that "full access" understates restrictions in the audit surface (#344).
            if (user.roles.includes('TENANT_ADMIN')) {
                return 'Rights: full access'
            }
            if (user.roles.includes('SUBSCRIBER')) {
                return 'Rights: not applicable (subscriber)'
            }
            if (user.roles.includes('GUEST')) {
                return 'Rights: not applicable (guest)'
            }
            return 'Rights: not applicable'
        }
        const rights = rightsByUser?.[user.userId]
        if (rights === undefined) {
            return 'Rights: loading…'
        }
        if (rights === null) {
            // Issue #344: a failed fetch was rendered as "full access", understating an editor's
            // restrictions in exactly the surface meant to audit them.
            return 'Rights: unavailable'
        }
        if (rights.restrictions.length === 0) {
            return 'Rights: full access'
        }
        const details = rights.restrictions
            .map((restriction) => `${restriction.entityType}/${restriction.operation}`)
            .join(', ')
        return `Rights: ${rights.restrictions.length} restriction${rights.restrictions.length === 1 ? '' : 's'} (${details})`
    }

    return (
        <PageStack>
                <AdminBreadcrumbs
                    items={[
                        {href: '/tenants', label: 'Tenants'},
                        {label: data?.tenant.name ?? `Tenant ${id}`},
                    ]}
                />
                {error ? (
                    <>
                        <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
                        <div>
                            <Button onClick={() => loadTenantData()} type="button" variant="outline">
                                Retry
                            </Button>
                        </div>
                    </>
                ) : null}
                {!error && isLoading && data === null ? (
                    <>
                        <TableSkeleton rows={3} />
                        <FormSkeleton />
                        <AdminLoadingText text="Loading tenant details…" />
                    </>
                ) : null}
                {data ? (
                    <>
                        <PageHeader
                            actions={<LinkButton href={`/tenants/${id}/storage`} variant="secondary">Storage</LinkButton>}
                            description={`Tenant slug: ${data.tenant.slug}`}
                            eyebrow="Tenant"
                            title={data.tenant.name}
                        />
                        <Card>
                            <CardHeader>
                                <CardTitle>Overview</CardTitle>
                                <CardDescription>
                                    Identity, lifecycle status, and content totals.
                                </CardDescription>
                            </CardHeader>
                            <CardContent><dl className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: '1fr', sm: 'repeat(2, 1fr)'}}) + ' dw-dl'}>
                            <div>
                                <dt>Slug</dt>
                                <dd>{data.tenant.slug}</dd>
                            </div>
                            <div>
                                <dt>Status</dt>
                                <dd><Badge variant={data.tenant.status === 'ACTIVE' ? 'default' : 'outline'}>{data.tenant.status}</Badge></dd>
                            </div>
                            <div>
                                <dt>Created</dt>
                                <dd>{new Date(data.tenant.createdAt).toLocaleString()}</dd>
                            </div>
                            <div>
                                <dt>Primary domain</dt>
                                <dd>{data.tenant.primaryDomain ?? '—'}</dd>
                            </div>
                            <div>
                                <dt>Episodes</dt>
                                <dd>{data.episodeCount}</dd>
                            </div>
                            <div>
                                <dt>Subscribers</dt>
                                <dd>{data.subscriberCount}</dd>
                            </div>
                            </dl></CardContent>
                        </Card>

                        {data.tenant.domains.length > 0 ? (
                            <Card>
                                <CardHeader>
                                    <CardTitle>Domains</CardTitle>
                                    <CardDescription>
                                        Verified domains can serve tenant traffic.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <EntityListView
                                        ariaLabel="Tenant domains"
                                        items={data.tenant.domains.map((domain) => ({
                                            id: domain.host,
                                            title: domain.host,
                                            descriptions: [
                                                domain.primary ? 'Primary' : 'Secondary',
                                                domain.verified ? 'Verified' : 'Not verified',
                                            ],
                                        }))}
                                        viewMode="list"
                                    />
                                </CardContent>
                            </Card>
                        ) : null}

                        <TenantEditForm
                            onUpdated={(tenant) =>
                                setData((current) =>
                                    current ? {...current, tenant} : current
                                )
                            }
                            tenant={data.tenant}
                            tenantId={id}
                        />

                        <TenantUploadLimitsForm
                            limits={data.tenant.uploadLimits}
                            onSaved={loadTenantData}
                            tenantId={id}
                        />

                        <Card aria-labelledby="tenant-lifecycle-heading" role="region">
                            <CardHeader>
                                <CardTitle id="tenant-lifecycle-heading">Lifecycle</CardTitle>
                                <CardDescription>
                                    Suspending blocks all tenant traffic immediately;
                                    reactivating restores it.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                            {lifecycleError ? (
                                <Alert aria-live="polite" variant="destructive"><AlertDescription>{lifecycleError}</AlertDescription></Alert>
                            ) : null}
                            {lifecycleStatus ? (
                                <p aria-live="polite" role="status" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                                    {lifecycleStatus}
                                </p>
                            ) : null}
                            {data.tenant.status === 'ACTIVE' ? (
                                <Button
                                    disabled={lifecycleBusy}
                                    onClick={() => {
                                        const confirmed = window.confirm(
                                            'Suspend this tenant? All of its users will immediately lose access.',
                                        )
                                        if (!confirmed) {
                                            return
                                        }
                                        void runLifecycle(
                                            `tenants/${id}/suspend`,
                                            'Tenant suspended.'
                                        )
                                    }}
                                    type="button"
                                    variant="destructive"
                                >
                                    {lifecycleBusy ? 'Working…' : 'Suspend'}
                                </Button>
                            ) : (
                                <Button
                                    disabled={lifecycleBusy}
                                    onClick={() =>
                                        void runLifecycle(
                                            `tenants/${id}/reactivate`,
                                            'Tenant reactivated.'
                                        )
                                    }
                                    type="button"
                                >
                                    {lifecycleBusy
                                        ? 'Working…'
                                        : 'Reactivate'}
                                </Button>
                            )}
                            </CardContent>
                        </Card>

                        <TenantModulesPanel tenantId={id} />

                        <TenantAnalyticsCard tenantId={id} />

                        <TenantSessionPanel
                            onSessionChange={() =>
                                setTenantSessionKey((value) => value + 1)
                            }
                        />

                        <DomainForceVerifyForm onVerified={loadTenantData} tenantId={id} />

                        <TenantProductsPanel sessionKey={tenantSessionKey} tenant={data.tenant} />

                        <SectionHeader
                            description={`Showing ${users.length} of ${totalMembers} member${totalMembers === 1 ? '' : 's'} (page ${memberPage + 1}). Deactivating removes access immediately.`}
                            title="Users"
                        />
                        {membersError ? (
                            <Alert variant="destructive">
                                <AlertDescription>{membersError}</AlertDescription>
                            </Alert>
                        ) : null}
                        {membersLoading && membersPage === null ? (
                            <TableSkeleton rows={3} />
                        ) : null}
                        {users.length > 0 ? (
                            <EntityListSection
                                ariaLabel="Tenant users"
                                items={users.map((user): EntityListViewItem => ({
                                    id: user.userId,
                                    title: user.name ?? user.email,
                                    description: user.name !== null ? user.email : undefined,
                                    descriptions: [
                                        `Roles: ${user.roles.join(', ')}`,
                                        rightsSummary(user),
                                        user.lastLoginAt
                                            ? `Last login: ${new Date(user.lastLoginAt).toLocaleString()}`
                                            : 'Last login: —',
                                    ],
                                    trailing: <Badge variant="outline">{user.status}</Badge>,
                                    extra: (
                                        <TenantUserActions
                                            onChanged={() => { loadTenantData(); loadMembers() }}
                                            tenantId={id}
                                            user={user}
                                        />
                                    ),
                                }))}
                                showSelection={false}
                                showViewToggle={false}
                                viewMode="list"
                            />
                        ) : !membersLoading && membersError === null && membersPage !== null ? (
                            <EmptyState
                                description="Invite the first member below."
                                title="No users"
                            />
                        ) : null}
                        <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                            <Button
                                aria-label="Previous member page"
                                disabled={memberPage === 0}
                                onClick={() => setMemberPage((current) => Math.max(0, current - 1))}
                                type="button"
                                variant="outline"
                            >
                                Previous page
                            </Button>
                            <Button
                                aria-label="Next member page"
                                disabled={(memberPage + 1) * MEMBER_PAGE_SIZE >= totalMembers}
                                onClick={() => setMemberPage((current) => current + 1)}
                                type="button"
                                variant="outline"
                            >
                                Next page
                            </Button>
                        </div>

                        <InviteTenantUserForm
                            onInvited={() => { loadMembers(); loadTenantData() }}
                            tenantId={id}
                        />
                    </>
                ) : null}
        </PageStack>
    )
}
