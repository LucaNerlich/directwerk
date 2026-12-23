import {Suspense} from 'react'
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {QueueJob} from '@directwerk/api/types'

const {state, getPlatformData, postPlatformData} = vi.hoisted(() => ({
    state: {job: null as QueueJob | null},
    getPlatformData: vi.fn(),
    postPlatformData: vi.fn(),
}))

vi.mock('@/lib/api/client', () => ({
    getPlatformData: (...args: unknown[]) => getPlatformData(...args),
    postPlatformData: (...args: unknown[]) => postPlatformData(...args),
}))

vi.mock('@/lib/api/usePlatformQuery', async () => {
    const {useState} = await import('react')
    return {
        usePlatformQuery: () => {
            const [data, setData] = useState<QueueJob | null>(state.job)
            return {data, error: null, isLoading: false, reload: vi.fn(), setData}
        },
    }
})

import JobPage from './page'

const JOB_ID = '11111111-1111-4111-8111-111111111111'

function job(overrides: Partial<QueueJob> = {}): QueueJob {
    return {
        id: JOB_ID,
        queue: 'email',
        payload: {},
        priority: 0,
        status: 'PROCESSING',
        availableAt: '2026-01-01T00:00:00Z',
        attempts: 1,
        maxAttempts: 3,
        lockedBy: 'worker-1',
        lockedUntil: '2026-01-01T00:05:00Z',
        lastError: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        ...overrides,
    }
}

async function renderPage(): Promise<void> {
    await act(async () => {
        render(
            <Suspense fallback={null}>
                <JobPage params={Promise.resolve({id: JOB_ID})} />
            </Suspense>,
        )
    })
}

beforeEach(() => {
    state.job = job()
    getPlatformData.mockReset()
    postPlatformData.mockReset()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
})

afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
})

describe('JobPage manual actions', () => {
    it.each(['QUEUED', 'FAILED'] as const)(
        'does not offer manual actions for a %s job',
        async (status) => {
            state.job = job({status, lockedBy: null, lockedUntil: null})

            await renderPage()

            expect(screen.getAllByText(status).length).toBeGreaterThan(0)
            expect(screen.queryByRole('button', {name: 'Mark complete'})).toBeNull()
            expect(screen.queryByRole('button', {name: 'Mark failed'})).toBeNull()
        },
    )

    it('completes a processing job and keeps the status message after it leaves PROCESSING', async () => {
        postPlatformData.mockResolvedValueOnce(
            job({status: 'COMPLETED', lockedBy: null, lockedUntil: null}),
        )

        await renderPage()
        fireEvent.click(screen.getByRole('button', {name: 'Mark complete'}))

        await waitFor(() => {
            expect(postPlatformData).toHaveBeenCalledWith(`queue/jobs/${JOB_ID}/complete`, {
                worker: 'worker-1',
            })
        })
        expect(await screen.findByText('Job marked complete.')).toBeInTheDocument()
        expect(screen.queryByRole('button', {name: 'Mark complete'})).toBeNull()
    })

    it('fails a locked processing job with its worker lease and updates the job state', async () => {
        postPlatformData.mockResolvedValueOnce(
            job({status: 'QUEUED', lockedBy: null, lockedUntil: null}),
        )

        await renderPage()
        fireEvent.click(screen.getByRole('button', {name: 'Mark failed'}))

        await waitFor(() => {
            expect(postPlatformData).toHaveBeenCalledWith(`queue/jobs/${JOB_ID}/fail`, {
                worker: 'worker-1',
                error: 'Manually failed from platform admin UI',
                retryDelaySeconds: 0,
            })
        })
        expect(await screen.findByText('Job marked failed.')).toBeInTheDocument()
        expect(screen.queryByRole('button', {name: 'Mark failed'})).toBeNull()
        expect(screen.getAllByText('QUEUED').length).toBeGreaterThan(0)
    })
})
