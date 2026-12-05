'use client'

import {parseStudioOverviewEnvelope} from '@directwerk/api/validation/catalog'
import type {StudioOverview} from '@directwerk/api/types'

import {studioGet} from './studioApiCore'

export async function getStudioOverview(): Promise<StudioOverview> {
    return studioGet(
        '/api/proxy/studio/overview',
        parseStudioOverviewEnvelope,
        'Der Server hat eine ungültige Übersicht gesendet.',
    )
}
