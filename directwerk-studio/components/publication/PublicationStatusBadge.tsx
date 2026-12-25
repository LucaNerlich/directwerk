import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {Badge} from '@directwerk/ui/components/badge'

import type {PublicationStatus} from '@directwerk/api/types'

const LABELS: Record<PublicationStatus, string> = {
    DRAFT: 'Entwurf',
    SCHEDULED: 'Geplant',
    PUBLISHED: 'Veröffentlicht',
    ARCHIVED: 'Archiviert',
}

export default function PublicationStatusBadge({status}: {status: PublicationStatus}) {
    const variant = status === 'PUBLISHED'
        ? 'default'
        : status === 'ARCHIVED'
          ? 'outline'
          : 'secondary'

    return (
        <Badge className={style({textTransform: 'uppercase'})} variant={variant}>
            {LABELS[status]}
        </Badge>
    )
}
