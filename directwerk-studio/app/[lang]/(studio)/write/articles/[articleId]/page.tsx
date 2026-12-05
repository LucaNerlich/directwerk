import {notFound} from 'next/navigation'

import {parseCanonicalIdParam} from '@/lib/routing/parseIdParam'
import {ArticleEditor} from '@/lib/dynamic/studioHeavy'

export default async function ArticleDetailPage({
    params,
}: {
    params: Promise<{articleId: string}>
}) {
    const {articleId: articleIdRaw} = await params
    const articleId = parseCanonicalIdParam(articleIdRaw)
    if (articleId === null) {
        notFound()
    }

    return <ArticleEditor articleId={articleId} />
}
