import {screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import SeriesPurgeDangerZone from '@/components/podcast/SeriesPurgeDangerZone'
import {previewSeriesPurge, purgeSeries} from '@/lib/api/podcastApi'
import {renderWithLocale} from '@/lib/i18n/testUtils'

vi.mock('@/lib/api/podcastApi', () => ({
    previewSeriesPurge: vi.fn(),
    purgeSeries: vi.fn(),
}))

const preview = {
    seriesId: 4,
    slug: 'alte-sendung',
    title: 'Alte Sendung',
    status: 'PUBLISHED',
    episodeCount: 12,
    accessRuleCount: 1,
    assetsToDelete: [{id: 21, filename: 'folge.mp3'}],
    assetsRetained: [{id: 20, filename: 'shared.jpg'}],
}

describe('SeriesPurgeDangerZone', () => {
    beforeEach(() => {
        vi.mocked(previewSeriesPurge).mockResolvedValue(preview)
        vi.mocked(purgeSeries).mockResolvedValue({
            seriesId: 4,
            deletedEpisodeCount: 12,
            deletedAccessRuleCount: 1,
            deletedAssetIds: [21],
            retainedAssetIds: [20],
        })
    })

    it('requires the slug and shows purge counts', async () => {
        const user = userEvent.setup()
        const onPurged = vi.fn()
        renderWithLocale(
            <SeriesPurgeDangerZone
                onPurged={onPurged}
                seriesId={4}
                slug="alte-sendung"
                title="Alte Sendung"
            />,
        )

        await user.click(screen.getByRole('button', {name: 'Sendung endgültig löschen…'}))
        expect(await screen.findByText('12 Folgen')).toBeInTheDocument()
        expect(screen.getByText(/1 Mediendateien werden aus dem Speicher entfernt/)).toBeInTheDocument()
        expect(screen.getByText(/1 Mediendateien bleiben/)).toBeInTheDocument()

        const confirm = screen.getByRole('button', {name: 'Endgültig löschen'})
        expect(confirm).toBeDisabled()
        await user.type(screen.getByLabelText('Slug zur Bestätigung'), 'alte-sendung')
        expect(confirm).toBeEnabled()
        await user.click(confirm)

        await waitFor(() => expect(purgeSeries).toHaveBeenCalledWith(4, 'alte-sendung'))
        expect(onPurged).toHaveBeenCalled()
    })
})
