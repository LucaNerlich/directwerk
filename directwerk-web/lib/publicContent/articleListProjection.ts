import type {PublicArticle} from '@directwerk/api/types'

/**
 * A public article row for list/catalog surfaces. The body is deliberately absent: lists only
 * need the entitlement signal, and shipping every free article body bloats the RSC payload
 * (#1415). `bodyUnlocked` replaces the empty-string sentinel so a future body render cannot
 * silently emit empty content.
 */
export type PublicArticleListItem = Omit<PublicArticle, 'body'> & {
    bodyUnlocked: boolean
}

export function projectArticleListRow(article: PublicArticle): PublicArticleListItem {
    const {body, ...rest} = article
    return {...rest, bodyUnlocked: body !== null}
}
