import AccessCodesClient from '@/components/manage/AccessCodesClient'
import SubscriptionModuleGate from '@/components/studio/SubscriptionModuleGate'
import TenantAdminGuard from '@/components/studio/TenantAdminGuard'

export default function AccessCodesPage(): React.JSX.Element {
    return (
        <SubscriptionModuleGate>
            <TenantAdminGuard>
                <AccessCodesClient />
            </TenantAdminGuard>
        </SubscriptionModuleGate>
    )
}
