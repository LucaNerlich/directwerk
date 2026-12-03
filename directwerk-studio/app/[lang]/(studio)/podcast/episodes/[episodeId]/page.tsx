import {EpisodeEditor} from '@/lib/dynamic/studioHeavy'

export default async function EpisodeDetailPage({
    params,
}: {
    params: Promise<{episodeId: string}>
}) {
    const {episodeId: episodeIdRaw} = await params
    const episodeId = /^\d+$/.test(episodeIdRaw) ? Number.parseInt(episodeIdRaw, 10) : Number.NaN
    if (!Number.isSafeInteger(episodeId) || episodeId < 1) {
        return <p>Ungültige Folge.</p>
    }

    return <EpisodeEditor episodeId={episodeId} />
}
