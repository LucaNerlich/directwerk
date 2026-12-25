'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'

import {AdminLoadingText, TableSkeleton} from '@/components/AdminLoading'
import CreateTenantForm from '@/components/CreateTenantForm'
import TenantListTable from '@/components/TenantListTable'
import {getPlatformTenantsPage} from '@/lib/api/client'
import {usePlatformQuery} from '@/lib/api/usePlatformQuery'

const PAGE_SIZE = 25

export default function TenantsPage(): React.JSX.Element {
    const [page, setPage] = useState(0)
    const [searchQuery, setSearchQuery] = useState('')
    const {
        data: tenantsPage,
        error,
        isLoading,
        reload: reloadTenants,
    } = usePlatformQuery(() => getPlatformTenantsPage(page, PAGE_SIZE, searchQuery), {
        fallbackError: 'Could not load tenants.',
        // The API trims, so the key must too; otherwise "alpha" and "alpha " refetch needlessly.
        queryKey: `${page}:${searchQuery.trim()}`,
    })

    function applySearch(nextQuery: string): void {
        // Keep the typed value (including a trailing space) in the input; the API call trims.
        setSearchQuery(nextQuery)
        setPage(0)
    }

    const tenants = tenantsPage?.content ?? null
    const hasPreviousPage = tenantsPage !== null && tenantsPage.page > 0
    const hasNextPage =
        tenantsPage !== null && (tenantsPage.page + 1) * tenantsPage.size < tenantsPage.totalElements

    return (
        <PageStack>
            <PageHeader
                description="Search, filter, and open tenant records."
                eyebrow="Platform administration"
                title="Tenants"
            />

            {error ? (
                <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            ) : null}

            {error ? (
                <div>
                    <Button onClick={reloadTenants} type="button" variant="outline">
                        Retry
                    </Button>
                </div>
            ) : null}

            {!error && tenants === null ? (
                <>
                    <TableSkeleton rows={6} />
                    <AdminLoadingText text="Loading tenants…" />
                </>
            ) : null}

            {tenants ? (
                <>
                    <TenantListTable
                        onQueryChange={applySearch}
                        query={searchQuery}
                        tenants={tenants}
                    />
                    {!error && !isLoading && tenantsPage ? (
                        <>
                            <p aria-live="polite" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                                Showing {tenantsPage.content.length} of {tenantsPage.totalElements}{' '}
                                tenants (page {tenantsPage.page + 1}, size {tenantsPage.size}).
                            </p>
                            <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                                <Button
                                    aria-label="Previous tenant page"
                                    disabled={!hasPreviousPage}
                                    onClick={() => setPage((current) => Math.max(0, current - 1))}
                                    type="button"
                                    variant="outline"
                                >
                                    Previous page
                                </Button>
                                <Button
                                    aria-label="Next tenant page"
                                    disabled={!hasNextPage}
                                    onClick={() => setPage((current) => current + 1)}
                                    type="button"
                                    variant="outline"
                                >
                                    Next page
                                </Button>
                            </div>
                        </>
                    ) : null}
                </>
            ) : null}

            <SectionHeader
                description="Creates the tenant record with an optional module preset. The first admin invitation is optional; omit admin email to create the tenant without one."
                title="Create tenant"
            />
            <CreateTenantForm onCreated={reloadTenants} />
        </PageStack>
    )
}
