'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {useEffect, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import EmptyState from '@directwerk/ui/components/empty-state'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import ResponsiveTable from '@directwerk/ui/components/responsive-table'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@directwerk/ui/components/table'

import {AdminLoadingText, TableSkeleton} from '@/components/AdminLoading'
import {getPlatformJobList, postPlatformData} from '@/lib/api/client'
import {usePlatformQuery} from '@/lib/api/usePlatformQuery'
import {
    JOB_STATUSES,
    KNOWN_JOB_QUEUES,
    type JobListPage,
    type JobListQuery,
    type StorageCleanupQueued,
} from '@directwerk/api/types'
import {formatTimestamp} from '@directwerk/api/format/datetime'
import {validateJobListQuery} from '@/lib/validation'

const DEFAULT_QUERY: JobListQuery = {
    offset: 0,
    limit: 20,
}

export default function JobsPage() {
    const [query, setQuery] = useState<JobListQuery>(DEFAULT_QUERY)
    const [filterError, setFilterError] = useState<string | null>(null)
    // Keep the last successful page visible while a filter/pagination change
    // refetches (no skeleton after the first load; stale rows stay until the
    // new page resolves).
    const [page, setPage] = useState<JobListPage | null>(null)
    const [cleanupPending, setCleanupPending] = useState(false)
    const [cleanupError, setCleanupError] = useState<string | null>(null)
    const [cleanupJobId, setCleanupJobId] = useState<string | null>(null)

    const {
        data,
        error,
        isLoading,
        reload: loadJobs,
    } = usePlatformQuery(() => getPlatformJobList(query), {
        fallbackError: 'Could not load queue jobs.',
        queryKey: JSON.stringify(query),
    })

    useEffect(() => {
        if (data !== null) {
            setPage(data)
        } else if (error !== null) {
            setPage(null)
        }
    }, [data, error])

    function applyFilters(formData: FormData): void {
        const validation = validateJobListQuery({
            queue: formData.get('queue'),
            status: formData.get('status'),
            offset: formData.get('offset'),
            limit: formData.get('limit'),
        })

        if (!validation.success) {
            setFilterError(validation.error)
            return
        }

        setFilterError(null)
        setQuery((current) => {
            // Changing the queue/status filters narrows the result set, so a
            // carried-over offset would land on an arbitrary (often empty)
            // page. Reset to the first page; an explicitly edited offset is
            // honored when the filters themselves are unchanged.
            const filtersChanged =
                validation.data.queue !== current.queue ||
                validation.data.status !== current.status
            return {
                ...validation.data,
                offset: filtersChanged ? 0 : (validation.data.offset ?? 0),
                limit: validation.data.limit ?? 20,
            }
        })
    }

    function resetFilters(): void {
        setFilterError(null)
        setQuery(DEFAULT_QUERY)
    }

    async function runStorageCleanup(): Promise<void> {
        const confirmed = window.confirm(
            'Scan the connected S3 storage for old media objects not referenced by any active asset row, then delete them and purge their public CDN URLs? RSS snapshots, staging uploads, folder markers and objects younger than one hour are skipped.',
        )
        if (!confirmed) {
            return
        }
        setCleanupPending(true)
        setCleanupError(null)
        try {
            const result = await postPlatformData<StorageCleanupQueued>(
                'storage/cleanup',
                {},
            )
            setCleanupJobId(result.jobId)
            await loadJobs()
        } catch {
            setCleanupError('Could not queue storage cleanup.')
        } finally {
            setCleanupPending(false)
        }
    }

    function goToPreviousPage(): void {
        if (!page || page.offset === 0) {
            return
        }

        setQuery((current) => ({
            ...current,
            offset: Math.max(0, page.offset - page.limit),
        }))
    }

    function goToNextPage(): void {
        if (!page || page.offset + page.limit >= page.total) {
            return
        }

        setQuery((current) => ({
            ...current,
            offset: page.offset + page.limit,
        }))
    }

    const hasPreviousPage = page !== null && page.offset > 0
    const hasNextPage =
        page !== null && page.offset + page.limit < page.total

    return (
        <PageStack>
                <PageHeader description="Inspect background processing and delivery attempts." eyebrow="Operations" title="Queue jobs" />

                <Card aria-labelledby="storage-cleanup-heading" role="region">
                    <CardHeader>
                        <CardTitle id="storage-cleanup-heading">S3 orphan cleanup</CardTitle>
                        <CardDescription>
                            Scan the connected object storage bucket for old media
                            objects that no active asset row references, delete them and
                            purge their public CDN URLs. RSS snapshots, staging
                            uploads, folder markers and objects newer than one
                            hour are skipped.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                        <div>
                            <Button
                                disabled={cleanupPending}
                                onClick={() => void runStorageCleanup()}
                                type="button"
                                variant="outline"
                            >
                                {cleanupPending
                                    ? 'Queueing cleanup…'
                                    : 'Scan and clean S3 storage'}
                            </Button>
                        </div>
                        {cleanupError ? (
                            <Alert variant="destructive">
                                <AlertDescription>{cleanupError}</AlertDescription>
                            </Alert>
                        ) : null}
                        {cleanupJobId ? (
                            <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                                Cleanup job queued:{' '}
                                <Link
                                    className={style({fontWeight: 'medium'}) + ' dw-link'}
                                    href={`/jobs/${cleanupJobId}`}
                                >
                                    {cleanupJobId}
                                </Link>
                            </p>
                        ) : null}
                    </CardContent>
                </Card>

                <Card aria-labelledby="job-filters-heading" role="region">
                    <CardHeader>
                        <CardTitle id="job-filters-heading">Filters</CardTitle>
                        <CardDescription>
                            Queue and status narrow the list. After sending an
                            invitation, filter by the email queue to inspect
                            the mail job.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                    <form
                        className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)'}})}
                        // Remount on every filter change so Reset clears the uncontrolled
                        // selects too (the audit page uses the same key).
                        key={JSON.stringify(query)}
                        onSubmit={(event) => {
                            event.preventDefault()
                            applyFilters(new FormData(event.currentTarget))
                        }}
                    >
                        <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                            <Label htmlFor="job-queue">Queue</Label>
                            <select className="dw-select"
                                
                                defaultValue={query.queue ?? ''}
                                id="job-queue"
                                name="queue"
                            >
                                <option value="">All queues</option>
                                {KNOWN_JOB_QUEUES.map((queueName) => (
                                    <option key={queueName} value={queueName}>
                                        {queueName}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                            <Label htmlFor="job-status">Status</Label>
                            <select className="dw-select"
                                
                                defaultValue={query.status ?? ''}
                                id="job-status"
                                name="status"
                            >
                                <option value="">All statuses</option>
                                {JOB_STATUSES.map((status) => (
                                    <option key={status} value={status}>
                                        {status}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                            <Label htmlFor="job-offset">Offset</Label>
                            <Input
                                id="job-offset"
                                inputMode="numeric"
                                min={0}
                                name="offset"
                                type="number"
                                defaultValue={query.offset ?? 0}
                            />
                        </div>
                        <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                            <Label htmlFor="job-limit">Limit</Label>
                            <Input
                                id="job-limit"
                                inputMode="numeric"
                                max={100}
                                min={1}
                                name="limit"
                                type="number"
                                defaultValue={query.limit ?? 20}
                            />
                        </div>
                        {filterError ? (
                            <Alert aria-live="polite" className={style({gridColumnStart: {default: 'auto', sm: 'span 2', lg: 'span 4'}, gridColumnEnd: {default: 'auto', sm: 'span 2', lg: 'span 4'}})} variant="destructive"><AlertDescription>{filterError}</AlertDescription></Alert>
                        ) : null}
                        <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8, gridColumnStart: {default: 'auto', sm: 'span 2', lg: 'span 4'}, gridColumnEnd: {default: 'auto', sm: 'span 2', lg: 'span 4'}})}>
                            <Button type="submit">Apply filters</Button>
                            <Button onClick={resetFilters} type="button" variant="outline">Reset</Button>
                        </div>
                    </form>
                    </CardContent>
                </Card>

                {error ? (
                    <>
                        <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
                        <div>
                            <Button onClick={() => loadJobs()} type="button" variant="outline">
                                Retry
                            </Button>
                        </div>
                    </>
                ) : null}
                {!error && isLoading && page === null ? (
                    <>
                        <TableSkeleton rows={6} />
                        <AdminLoadingText text="Loading queue jobs…" />
                    </>
                ) : null}

                {page ? (
                    <>
                        <p aria-live="polite" className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                            Showing {page.items.length} of {page.total} jobs
                            (offset {page.offset}, limit {page.limit}).
                        </p>

                        {page.items.length > 0 ? (
                            <ResponsiveTable label="Queue jobs">
                                <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead scope="col">Job ID</TableHead>
                                        <TableHead scope="col">Queue</TableHead>
                                        <TableHead scope="col">Status</TableHead>
                                        <TableHead scope="col">Attempts</TableHead>
                                        <TableHead scope="col">Updated</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {page.items.map((job) => (
                                        <TableRow key={job.id}>
                                            <TableCell>
                                                <Link className={style({fontWeight: 'medium'}) + ' dw-link'} href={`/jobs/${job.id}`}>
                                                    {job.id}
                                                </Link>
                                            </TableCell>
                                            <TableCell>{job.queue}</TableCell>
                                            <TableCell><Badge variant="outline">{job.status}</Badge></TableCell>
                                            <TableCell>
                                                {job.attempts}/{job.maxAttempts}
                                            </TableCell>
                                            <TableCell>
                                                {formatTimestamp(job.updatedAt)}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                            </ResponsiveTable>
                        ) : (
                            <EmptyState
                                description="Try a different queue or status, or reset the filters."
                                title="No jobs match the current filters"
                            />
                        )}

                        <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                            <Button
                                aria-label="Previous jobs page"
                                disabled={!hasPreviousPage}
                                onClick={goToPreviousPage}
                                type="button"
                                variant="outline"
                            >
                                Previous page
                            </Button>
                            <Button
                                aria-label="Next jobs page"
                                disabled={!hasNextPage}
                                onClick={goToNextPage}
                                type="button"
                                variant="outline"
                            >
                                Next page
                            </Button>
                        </div>
                    </>
                ) : null}
        </PageStack>
    )
}
