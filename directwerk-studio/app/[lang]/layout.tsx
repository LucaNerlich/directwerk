import type {Metadata} from 'next'
import {headers} from 'next/headers'
import {connection} from 'next/server'

import UmamiAnalytics from '@directwerk/ui/components/umami-analytics'

import {LocaleProvider} from '@/components/i18n/LocaleProvider'
import StudioSpectrumProvider from '@/components/spectrum-provider'
import {ThemeProvider} from '@/components/theme-provider'
import {assertLocale, getDictionary, locales} from '@/lib/i18n'
import {resolveStudioSiteContext} from '@/lib/site/requireSiteConfig'
import {tenantBrandImageSrc} from '@/lib/site/tenantBrandImageSrc'
import {themeInitScript} from '@/lib/studio/theme-init-script'

export async function generateStaticParams() {
    return locales.map((lang) => ({lang}))
}

export async function generateMetadata({
    params,
}: {
    params: Promise<{lang: string}>
}): Promise<Metadata> {
    const {lang} = await params
    const dictionary = await getDictionary(lang)
    const {config} = await resolveStudioSiteContext()
    const brandIcon = tenantBrandImageSrc(
        config.branding.faviconUrl,
        config.branding.logoUrl,
    )
    return {
        title: dictionary.meta.productName,
        description:
            lang === 'en'
                ? 'Creator dashboard for Directwerk publishers'
                : 'Creator-Dashboard für Directwerk-Publisher',
        alternates: {
            languages: {
                de: '/de',
                en: '/en',
            },
        },
        ...(brandIcon !== null ? {icons: {icon: brandIcon}} : {}),
    }
}

export default async function LangLayout({
    children,
    params,
}: Readonly<{
    children: React.ReactNode
    params: Promise<{lang: string}>
}>) {
    await connection()
    const {lang: langParam} = await params
    const lang = assertLocale(langParam)
    const dictionary = await getDictionary(lang)
    // Proxy forwards the CSP script nonce on every request (see directwerkProxy).
    const nonce = (await headers()).get('x-nonce') ?? undefined

    return (
        <html lang={lang} suppressHydrationWarning>
            <head>
                {/* Parse-blocking: applies .dark/.light before first paint (FOUC). */}
                <script
                    nonce={nonce}
                    dangerouslySetInnerHTML={{__html: themeInitScript()}}
                />
            </head>
            <body>
                <UmamiAnalytics />
                <ThemeProvider>
                    <StudioSpectrumProvider lang={lang}>
                        <LocaleProvider dictionary={dictionary} lang={lang}>
                            {children}
                        </LocaleProvider>
                    </StudioSpectrumProvider>
                </ThemeProvider>
            </body>
        </html>
    )
}
