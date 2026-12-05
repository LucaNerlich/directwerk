import {notFound} from 'next/navigation'

import {parseCanonicalIdParam} from '@/lib/routing/parseIdParam'
import DigitalPublicationEditor from '@/components/media/DigitalPublicationEditor'

interface BonusPublicationPageProps {
    params: Promise<{publicationId: string}>
}

export default async function BonusPublicationPage({
    params,
}: BonusPublicationPageProps): Promise<React.JSX.Element> {
    const {publicationId} = await params
    const id = parseCanonicalIdParam(publicationId)
    if (id === null) {
        notFound()
    }
    return <DigitalPublicationEditor publicationId={id} />
}
