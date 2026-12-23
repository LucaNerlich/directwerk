import {notFound} from 'next/navigation'

import SeriesEditor from '@/components/podcast/SeriesEditor'
import {parseCanonicalIdParam} from '@/lib/routing/parseIdParam'

export default async function SeriesDetailPage({
    params,
}: {
    params: Promise<{seriesId: string}>
}): Promise<React.JSX.Element> {
    const {seriesId: seriesIdRaw} = await params
    const seriesId = parseCanonicalIdParam(seriesIdRaw)
    if (seriesId === null) {
        notFound()
    }

    return <SeriesEditor seriesId={seriesId} />
}
