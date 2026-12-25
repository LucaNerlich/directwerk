'use client'

import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {useState, type ReactNode} from 'react'

import BrandTheme from '@directwerk/ui/components/brand-theme'
import AppShell from '@directwerk/ui/components/layout/app-shell'
import {usePathname} from 'next/navigation'

import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import DeskSwitcher from '@/components/studio/DeskSwitcher'
import LogoutButton from '@/components/studio/LogoutButton'
import SideNav from '@/components/studio/SideNav'
import {resolveMobileShell} from '@/lib/studio/mobileShell'
import {useActiveDesk} from '@/lib/studio/useActiveDesk'
import {SiteConfigProvider} from '@/lib/site/SiteConfigProvider'
import {tenantBrandImageSrc} from '@/lib/site/tenantBrandImageSrc'
import type {SiteConfig} from '@directwerk/api/types'

function tenantHomeInitial(name: string): string {
    const trimmed = name.trim()
    return trimmed.length > 0 ? trimmed.charAt(0).toUpperCase() : '?'
}

const brandBox = style({size: 20, flexShrink: 0, borderRadius: 'default'})
const brandImage = style({objectFit: 'cover'})
const brandFallback = style({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'accent-subtle',
    color: 'accent',
    font: 'ui-xs',
    fontWeight: 'bold',
})
const brandWrap = style({display: 'flex', minWidth: 0, flexDirection: 'column', gap: 12})
const brandLink = style({
    display: 'flex',
    minWidth: 0,
    alignItems: 'center',
    gap: 8,
    borderRadius: 'default',
    outlineStyle: 'none',
    textDecoration: 'none',
}) + ' dw-focus-ring'
const brandCopy = style({minWidth: 0})
const brandName = style({truncate: true, fontSize: 'body-sm', fontWeight: 'bold'})
const brandMeta = style({fontSize: 'ui-xs', color: 'neutral-subdued'})

function TenantBrandMark({
    branding,
    name,
}: {
    branding: SiteConfig['branding']
    name: string
}): React.JSX.Element {
    const [imageFailed, setImageFailed] = useState(false)
    const src = imageFailed ? null : tenantBrandImageSrc(branding.faviconUrl, branding.logoUrl)
    if (src !== null) {
        return (
            <img
                alt=""
                className={brandBox + ' ' + brandImage}
                height={32}
                onError={() => setImageFailed(true)}
                src={src}
                width={32}
            />
        )
    }
    return (
        <span aria-hidden="true" className={brandBox + ' ' + brandFallback}>
            {tenantHomeInitial(name)}
        </span>
    )
}

export default function StudioShell({
    config,
    children,
}: {
    config: SiteConfig
    children: ReactNode
}) {
    const dict = useDictionary()
    const pathname = usePathname()
    const activeDesk = useActiveDesk(config)
    const mobile = resolveMobileShell(pathname, dict, activeDesk)

    return (
        <SiteConfigProvider config={config}>
            <BrandTheme
                className="dw-brand"
                primaryHex={config.branding.primaryColor}
                secondaryHex={config.branding.secondaryColor}
            >
                <AppShell
                    brand={
                        <div className={brandWrap}>
                            <LocaleLink
                                aria-label={config.tenant.name}
                                className={brandLink}
                                href="/"
                                title={config.tenant.name}
                            >
                                <TenantBrandMark branding={config.branding} name={config.tenant.name} />
                                <span className={brandCopy}>
                                    <p className={brandName}>{config.tenant.name}</p>
                                    <p className={brandMeta}>{dict.meta.productName}</p>
                                </span>
                            </LocaleLink>
                            <DeskSwitcher config={config} />
                        </div>
                    }
                    navigation={<SideNav config={config} />}
                    footer={<LogoutButton publicSiteUrl={config.publicSiteUrl} />}
                    mobileTitle={mobile.title}
                    mobilePrimaryAction={
                        mobile.primaryHref !== null && mobile.primaryLabel !== null ? (
                            <LocaleButtonLink
                                className={style({flexShrink: 0})}
                                href={mobile.primaryHref}
                                size="sm"
                            >
                                {mobile.primaryLabel}
                            </LocaleButtonLink>
                        ) : undefined
                    }
                    navigationTriggerLabel={dict.shell.openNav}
                    skipLinkLabel={dict.shell.skipToContent}
                    collapseNavLabel={dict.shell.collapseNav}
                    expandNavLabel={dict.shell.expandNav}
                    mobileSidebarTitle={dict.shell.mobileSidebarTitle}
                    mobileSidebarDescription={dict.shell.mobileSidebarDescription}
                    closeLabel={dict.common.close}
                    navigationCloseSignal={pathname}
                >
                    {children}
                </AppShell>
            </BrandTheme>
        </SiteConfigProvider>
    )
}
