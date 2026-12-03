import {ArticleEditor} from '@/lib/dynamic/studioHeavy'

export default async function ArticleDetailPage({
    params,
}: {
    params: Promise<{articleId: string}>
}) {
    const {articleId: articleIdRaw} = await params
    const articleId = /^\d+$/.test(articleIdRaw) ? Number.parseInt(articleIdRaw, 10) : Number.NaN
    if (!Number.isSafeInteger(articleId) || articleId < 1) {
        return <p>Ungültiger Beitrag.</p>
    }

    return <ArticleEditor articleId={articleId} />
}
