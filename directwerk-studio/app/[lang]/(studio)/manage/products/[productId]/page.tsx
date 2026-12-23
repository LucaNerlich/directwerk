import {notFound} from 'next/navigation'

import ProductEditor from '@/components/manage/ProductEditor'
import SubscriptionModuleGate from '@/components/studio/SubscriptionModuleGate'
import TenantAdminGuard from '@/components/studio/TenantAdminGuard'
import {parseCanonicalIdParam} from '@/lib/routing/parseIdParam'

interface ProductPageProps {
    params: Promise<{productId: string}>
}

export default async function ProductPage({
    params,
}: ProductPageProps): Promise<React.JSX.Element> {
    const {productId: productIdRaw} = await params
    const productId = parseCanonicalIdParam(productIdRaw)
    if (productId === null) {
        notFound()
    }

    return (
        <SubscriptionModuleGate>
            <TenantAdminGuard>
                <ProductEditor productId={productId} />
            </TenantAdminGuard>
        </SubscriptionModuleGate>
    )
}
