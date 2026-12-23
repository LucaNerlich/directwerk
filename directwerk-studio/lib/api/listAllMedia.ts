import {listMedia} from '@/lib/api/mediaApi'
import {walkAllPages} from '@/lib/api/walkAllPages'
import type {MediaAsset, TenantMediaQuery} from '@directwerk/api/types'

/** Matches MediaLibraryClient; API caps a page at 100 rows. */
const MEDIA_LIST_PAGE_SIZE = 100

export type ListAllMediaQuery = Omit<TenantMediaQuery, 'limit' | 'offset'>

/**
 * Walks offset/limit media pages until a short page.
 * Pickers must not stop at the API default first page (#885).
 */
export async function listAllMedia(query?: ListAllMediaQuery): Promise<MediaAsset[]> {
    return walkAllPages(
        (offset, limit) => listMedia({...query, limit, offset}),
        MEDIA_LIST_PAGE_SIZE,
    )
}
