import {notFound} from 'next/navigation'

import FormatEditor from '@/components/podcast/FormatEditor'
import {parseCanonicalIdParam} from '@/lib/routing/parseIdParam'

interface FormatPageProps {
    params: Promise<{formatId: string}>
}

export default async function FormatPage({
    params,
}: FormatPageProps): Promise<React.JSX.Element> {
    const {formatId: formatIdRaw} = await params
    const formatId = parseCanonicalIdParam(formatIdRaw)
    if (formatId === null) {
        notFound()
    }

    return <FormatEditor formatId={formatId} />
}
