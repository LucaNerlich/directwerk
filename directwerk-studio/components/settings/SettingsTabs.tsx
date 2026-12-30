'use client'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {SubnavTabs} from '@/components/studio/HubSubnav'
import {buildSettingsTabs} from '@/lib/studio/navigation'
import {stripLangPrefix} from '@/lib/i18n/paths'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'
import {usePathname} from 'next/navigation'

export default function SettingsTabs(): React.JSX.Element {
    const pathname = usePathname()
    const path = stripLangPrefix(pathname)
    const dict = useDictionary()
    const config = useSiteConfig()
    const tabs = buildSettingsTabs(config, dict)

    return (
        <SubnavTabs
            ariaLabel={dict.nav.verwaltung.settings}
            items={tabs.map((tab) => ({
                href: tab.href,
                label: tab.label,
                active: tab.match(path),
            }))}
        />
    )
}
