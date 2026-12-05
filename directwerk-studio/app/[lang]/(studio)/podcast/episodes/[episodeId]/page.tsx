import {notFound} from 'next/navigation'

import {parseCanonicalIdParam} from '@/lib/routing/parseIdParam'
import {EpisodeEditor} from '@/lib/dynamic/studioHeavy'

export default async function EpisodeDetailPage({
    params,
}: {
    params: Promise<{episodeId: string}>
}) {
    const {episodeId: episodeIdRaw} = await params
    const episodeId = parseCanonicalIdParam(episodeIdRaw)
    if (episodeId === null) {
        notFound()
    }

    return <EpisodeEditor episodeId={episodeId} />
}
