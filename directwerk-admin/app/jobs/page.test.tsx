import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import JobsPage from '@/app/jobs/page'
import {getPlatformJobList, postPlatformData} from '@/lib/api/client'

const {mockRouter} = vi.hoisted(() => ({
    mockRouter: {replace: vi.fn()},
}))

vi.mock('next/navigation', () => ({
    // Stable router identity: a fresh object per render would retrigger the
    // page's data effect on every render (production useRouter is stable).
    useRouter: () => mockRouter,
}))

vi.mock('@/lib/api/client', () => ({
    getPlatformJobList: vi.fn(),
    postPlatformData: vi.fn(),
}))

const getPlatformJobListMock = vi.mocked(getPlatformJobList)
const postPlatformDataMock = vi.mocked(postPlatformData)

beforeEach(() => {
    getPlatformJobListMock.mockResolvedValue({
        items: [],
        total: 0,
        offset: 0,
        limit: 20,
    })
    postPlatformDataMock.mockResolvedValue({
        jobId: '11111111-1111-4111-8111-111111111111',
    })
})

afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.clearAllMocks()
})

describe('JobsPage', () => {
    it('loads all queues by default and exposes every application queue', async () => {
        render(<JobsPage />)

        const queueSelect = screen.getByRole('combobox', {name: 'Queue'})
        const queueOptions = within(queueSelect)
            .getAllByRole('option')
            .map((option) => ({label: option.textContent, value: option.getAttribute('value')}))

        expect(queueSelect).toHaveValue('')
        expect(queueOptions).toEqual([
            {label: 'All queues', value: ''},
            {label: 'email', value: 'email'},
            {label: 'content-notify', value: 'content-notify'},
            {label: 'stripe-webhook', value: 'stripe-webhook'},
            {
                label: 'podcast-rss-feed-refresh',
                value: 'podcast-rss-feed-refresh',
            },
            {
                label: 'article-rss-feed-refresh',
                value: 'article-rss-feed-refresh',
            },
            {label: 'remote-asset-ingest', value: 'remote-asset-ingest'},
            {label: 'media-s3-delete', value: 'media-s3-delete'},
            {label: 'media-cdn-purge', value: 'media-cdn-purge'},
            {label: 'media-staging-cleanup', value: 'media-staging-cleanup'},
            {label: 'media-orphan-cleanup', value: 'media-orphan-cleanup'},
        ])

        await waitFor(() => {
            expect(getPlatformJobListMock).toHaveBeenCalledWith({
                offset: 0,
                limit: 20,
            })
        })
    })

    it('can filter the list by a non-email queue', async () => {
        render(<JobsPage />)

        fireEvent.change(screen.getByRole('combobox', {name: 'Queue'}), {
            target: {value: 'stripe-webhook'},
        })
        fireEvent.click(screen.getByRole('button', {name: 'Apply filters'}))

        await waitFor(() => {
            expect(getPlatformJobListMock).toHaveBeenLastCalledWith({
                queue: 'stripe-webhook',
                offset: 0,
                limit: 20,
            })
        })
    })

    it('resets the offset when the queue filter changes mid-list', async () => {
        render(<JobsPage />)

        await waitFor(() => {
            expect(getPlatformJobListMock).toHaveBeenCalledWith({
                offset: 0,
                limit: 20,
            })
        })

        fireEvent.change(screen.getByRole('spinbutton', {name: 'Offset'}), {
            target: {value: '40'},
        })
        fireEvent.click(screen.getByRole('button', {name: 'Apply filters'}))

        await waitFor(() => {
            expect(getPlatformJobListMock).toHaveBeenLastCalledWith({
                offset: 40,
                limit: 20,
            })
        })

        fireEvent.change(screen.getByRole('combobox', {name: 'Queue'}), {
            target: {value: 'email'},
        })
        fireEvent.click(screen.getByRole('button', {name: 'Apply filters'}))

        await waitFor(() => {
            expect(getPlatformJobListMock).toHaveBeenLastCalledWith({
                queue: 'email',
                offset: 0,
                limit: 20,
            })
        })
    })

    it('triggers the S3 orphan cleanup job after confirmation', async () => {
        const confirmMock = vi.spyOn(window, 'confirm').mockReturnValue(true)
        render(<JobsPage />)

        await waitFor(() => {
            expect(getPlatformJobListMock).toHaveBeenCalled()
        })
        fireEvent.click(
            screen.getByRole('button', {name: 'Scan and clean S3 storage'}),
        )

        await waitFor(() => {
            expect(postPlatformDataMock).toHaveBeenCalledWith('storage/cleanup', {})
        })
        expect(confirmMock).toHaveBeenCalled()
        expect(
            await screen.findByRole('link', {
                name: '11111111-1111-4111-8111-111111111111',
            }),
        ).toHaveAttribute(
            'href',
            '/jobs/11111111-1111-4111-8111-111111111111',
        )
    })

    it('does not trigger storage cleanup when confirmation is cancelled', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(false)
        render(<JobsPage />)

        await waitFor(() => {
            expect(getPlatformJobListMock).toHaveBeenCalled()
        })
        fireEvent.click(
            screen.getByRole('button', {name: 'Scan and clean S3 storage'}),
        )

        expect(postPlatformDataMock).not.toHaveBeenCalled()
    })

    it('shows the loading skeleton while retrying after a failure', async () => {
        getPlatformJobListMock.mockRejectedValueOnce(new Error('unavailable'))
        getPlatformJobListMock.mockImplementationOnce(
            () => new Promise(() => {}),
        )
        render(<JobsPage />)

        expect(await screen.findByText('Could not load queue jobs.')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', {name: 'Retry'}))

        expect(await screen.findByText('Loading queue jobs…')).toBeInTheDocument()
        await waitFor(() => {
            expect(getPlatformJobListMock).toHaveBeenCalledTimes(2)
        })
    })
})
