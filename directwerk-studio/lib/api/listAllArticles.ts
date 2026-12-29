import {listArticles} from '@/lib/api/writeApi'
import {walkAllPages} from '@directwerk/api/client/paging'
import type {ArticleSummary} from '@directwerk/api/types'

/** API default/max page size for publication lists. */
const ARTICLE_LIST_PAGE_SIZE = 100

/**
 * Walks offset/limit article pages until a short page.
 * Slug checks, analytics totals, and setup must not stop at the first page (#953).
 */
export async function listAllArticles(maxPages?: number): Promise<ArticleSummary[]> {
    return walkAllPages(
        (offset, limit) => listArticles({limit, offset, summary: true}),
        ARTICLE_LIST_PAGE_SIZE,
        maxPages,
    )
}
