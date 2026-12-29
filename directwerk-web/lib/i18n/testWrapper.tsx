import type {ReactNode} from 'react'

import type {PublicSiteConfig} from '@directwerk/api/types'
import {ThemeProvider} from '@directwerk/ui/components/theme-provider'

import {LocaleProvider} from './LocaleProvider'
import {testDictionary} from './testDictionary'
import {SiteConfigProvider} from '@/lib/site/SiteConfigProvider'

/** Wraps a client tree in the German `LocaleProvider` for unit tests. */
export function TestLocale({children}: {children: ReactNode}): React.JSX.Element {
    return (
        <ThemeProvider defaultTheme="light" storageKey="dw.web.theme">
            <LocaleProvider lang="de" dictionary={testDictionary}>
                {children}
            </LocaleProvider>
        </ThemeProvider>
    )
}

/** Minimal locale + optional site-config wrapper for hook tests. */
export function TestHookProviders({
    children,
    siteConfig,
}: {
    children: ReactNode
    siteConfig?: PublicSiteConfig
}): React.JSX.Element {
    return (
        <LocaleProvider lang="de" dictionary={testDictionary}>
            {siteConfig === undefined ? (
                children
            ) : (
                <SiteConfigProvider config={siteConfig}>{children}</SiteConfigProvider>
            )}
        </LocaleProvider>
    )
}
