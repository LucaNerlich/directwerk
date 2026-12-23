import {notFound} from 'next/navigation'

import CategoryEditor from '@/components/manage/CategoryEditor'
import {parseCanonicalIdParam} from '@/lib/routing/parseIdParam'

interface CategoryPageProps {
    params: Promise<{categoryId: string}>
}

export default async function CategoryPage({
    params,
}: CategoryPageProps): Promise<React.JSX.Element> {
    const {categoryId: categoryIdRaw} = await params
    const categoryId = parseCanonicalIdParam(categoryIdRaw)
    if (categoryId === null) {
        notFound()
    }

    return <CategoryEditor categoryId={categoryId} />
}
