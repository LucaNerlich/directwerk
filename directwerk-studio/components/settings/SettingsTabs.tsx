'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {buildSettingsTabs} from '@/lib/studio/navigation'
import {stripLangPrefix} from '@/lib/i18n/paths'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'
import {usePathname} from 'next/navigation'

const tabStyle = style({
    display: 'inline-flex',
    minHeight: 36,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderStyle: 'solid',
    paddingX: 12,
    paddingY: 8,
    font: 'body-sm',
    textDecoration: 'none',
    borderColor: {
        default: 'transparent',
        isActive: 'accent-900',
    },
    color: {
        default: 'neutral-subdued',
        isActive: 'neutral',
    },
    fontWeight: {
        default: 'normal',
        isActive: 'bold',
    },
})

export default function SettingsTabs(): React.JSX.Element {
    const pathname = usePathname()
    const path = stripLangPrefix(pathname)
    const dict = useDictionary()
    const config = useSiteConfig()
    const tabs = buildSettingsTabs(config, dict)

    return (
        <nav aria-label={dict.nav.verwaltung.settings} className={style({borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-300'})}>
            <ul className={style({marginBottom: 0, display: 'flex', flexWrap: 'wrap', gap: 4})}>
                {tabs.map((tab) => {
                    const active = tab.match(path)
                    return (
                        <li key={tab.href}>
                            <LocaleLink
                                aria-current={active ? 'page' : undefined}
                                className={tabStyle({isActive: active})}
                                href={tab.href}
                            >
                                {tab.label}
                            </LocaleLink>
                        </li>
                    )
                })}
            </ul>
        </nav>
    )
}
