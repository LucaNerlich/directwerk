'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {use, useState} from 'react'

import {Alert, AlertDescription, AlertTitle} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'

import AdminBreadcrumbs from '@/components/AdminBreadcrumbs'
import {AdminLoadingText, FormSkeleton} from '@/components/AdminLoading'
import {getPlatformData, postPlatformData} from '@/lib/api/client'
import {usePlatformQuery} from '@/lib/api/usePlatformQuery'
import type {QueueJob} from '@directwerk/api/types'
import {formatTimestamp} from '@directwerk/api/format/datetime'

interface JobPageProps {
    params: Promise<{id: string}>
}

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function formatPayload(payload: unknown): string {
    return JSON.stringify(payload, null, 2)
}

const ADMIN_WORKER = 'platform-admin-ui'

export default function JobPage({params}: JobPageProps) {
    const {id} = use(params)
    const isValidId = UUID_PATTERN.test(id)
    const [actionBusy, setActionBusy] = useState(false)
    const [actionMessage, setActionMessage] = useState<string | null>(null)

    const {
        data: job,
        error: queryError,
        isLoading,
        reload: reloadJob,
        setData: setJob,
    } = usePlatformQuery(() => getPlatformData<QueueJob>(`queue/jobs/${id}`), {
        fallbackError: 'Could not load job details.',
        enabled: isValidId,
        queryKey: `job:${id}`,
    })

    const error = isValidId ? queryError : 'Invalid job identifier.'

    async function handleComplete(): Promise<void> {
        if (job === null) {
            return
        }
        const confirmed = window.confirm(
            'Mark this job complete? Manual completion is for stuck jobs only — prefer letting the worker finish.',
        )
        if (!confirmed) {
            return
        }
        setActionBusy(true)
        setActionMessage(null)
        try {
            const updated = await postPlatformData<QueueJob>(
                `queue/jobs/${job.id}/complete`,
                {worker: job.lockedBy ?? ADMIN_WORKER},
            )
            setJob(updated)
            setActionMessage('Job marked complete.')
        } catch {
            setActionMessage('Could not complete job.')
        } finally {
            setActionBusy(false)
        }
    }

    async function handleFail(): Promise<void> {
        if (job === null) {
            return
        }
        const confirmed = window.confirm(
            'Mark this job failed? It becomes eligible for retry according to its queue policy.',
        )
        if (!confirmed) {
            return
        }
        setActionBusy(true)
        setActionMessage(null)
        try {
            const updated = await postPlatformData<QueueJob>(
                `queue/jobs/${job.id}/fail`,
                {
                    worker: job.lockedBy ?? ADMIN_WORKER,
                    error: 'Manually failed from platform admin UI',
                    retryDelaySeconds: 0,
                },
            )
            setJob(updated)
            setActionMessage('Job marked failed.')
        } catch {
            setActionMessage('Could not fail job.')
        } finally {
            setActionBusy(false)
        }
    }

    const canOperate =
        job !== null &&
        (job.status === 'PROCESSING' || job.status === 'QUEUED' || job.status === 'FAILED')

    return (
        <PageStack>
                <AdminBreadcrumbs
                    items={[
                        {href: '/jobs', label: 'Queue jobs'},
                        {label: job?.id ?? id},
                    ]}
                />

                {error ? (
                    <>
                        <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
                        <div>
                            <Button onClick={() => reloadJob()} type="button" variant="outline">
                                Retry
                            </Button>
                        </div>
                    </>
                ) : null}
                {!error && isLoading ? (
                    <>
                        <FormSkeleton />
                        <AdminLoadingText text="Loading job details…" />
                    </>
                ) : null}

                {!error && !isLoading && job ? (
                    <>
                        <PageHeader
                            actions={<Badge variant="outline">{job.status}</Badge>}
                            description={`Queue ${job.queue} · attempt ${job.attempts} of ${job.maxAttempts}.`}
                            eyebrow="Queue job"
                            title={job.id}
                        />

                        {job.status === 'FAILED' && job.lastError ? (
                            <Alert variant="destructive"><AlertTitle>Last error</AlertTitle><AlertDescription>{job.lastError}</AlertDescription></Alert>
                        ) : null}

                        {canOperate ? (
                            <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12})}>
                                <Button
                                    disabled={actionBusy}
                                    onClick={() => {
                                        void handleComplete()
                                    }}
                                    type="button"
                                >
                                    Mark complete
                                </Button>
                                <Button
                                    disabled={actionBusy}
                                    onClick={() => {
                                        void handleFail()
                                    }}
                                    type="button"
                                    variant="outline"
                                >
                                    Mark failed
                                </Button>
                                {actionMessage !== null ? (
                                    <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">
                                        {actionMessage}
                                    </p>
                                ) : null}
                                <p className={style({width: 'full', fontSize: 'body-sm', color: 'neutral-subdued'})}>
                                    Manual completion is for stuck jobs only —
                                    prefer letting the worker finish.
                                </p>
                            </div>
                        ) : null}

                        <Card>
                            <CardHeader>
                                <CardTitle>Job details</CardTitle>
                                <CardDescription>
                                    Lifecycle, locking, and error state.
                                </CardDescription>
                            </CardHeader>
                            <CardContent><dl className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)'}}) + ' dw-dl'}>
                            <dt>Queue</dt>
                            <dd>{job.queue}</dd>
                            <dt>Status</dt>
                            <dd>{job.status}</dd>
                            <dt>Priority</dt>
                            <dd>{job.priority}</dd>
                            <dt>Attempts</dt>
                            <dd>
                                {job.attempts}/{job.maxAttempts}
                            </dd>
                            <dt>Available at</dt>
                            <dd>{formatTimestamp(job.availableAt)}</dd>
                            <dt>Locked by</dt>
                            <dd>{job.lockedBy ?? '—'}</dd>
                            <dt>Locked until</dt>
                            <dd>{formatTimestamp(job.lockedUntil)}</dd>
                            <dt>Last error</dt>
                            <dd>{job.lastError ?? '—'}</dd>
                            <dt>Created at</dt>
                            <dd>{formatTimestamp(job.createdAt)}</dd>
                            <dt>Updated at</dt>
                            <dd>{formatTimestamp(job.updatedAt)}</dd>
                            </dl></CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle>Payload</CardTitle>
                                <CardDescription>
                                    Job input as queued by the producer.
                                </CardDescription>
                            </CardHeader>
                            <CardContent><pre className={style({maxHeight: 384, overflow: 'auto', borderRadius: 'lg', backgroundColor: 'neutral-subtle', padding: 16, fontSize: 'ui-xs'})}>{formatPayload(job.payload)}</pre></CardContent>
                        </Card>
                    </>
                ) : null}
        </PageStack>
    )
}
