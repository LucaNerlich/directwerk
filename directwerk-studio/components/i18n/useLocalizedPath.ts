'use client'

import {useCallback} from 'react'
import {usePathname} from 'next/navigation'

import {type Locale} from '@/lib/i18n/config'
import {localizedPath, swapLangInPath} from '@/lib/i18n/paths'

import {useLocale} from './LocaleProvider'

export function useLocalizedPath(): (path: string) => string {
    const lang = useLocale()
    return useCallback((path: string) => localizedPath(lang, path), [lang])
}

export function useSwapLangPath(): (nextLang: Locale) => string {
    const pathname = usePathname()
    return useCallback(
        (nextLang: Locale) =>
            swapLangInPath(
                `${pathname}${window.location.search}${window.location.hash}`,
                nextLang,
            ),
        [pathname],
    )
}
