'use client'

import {Provider} from '@react-spectrum/s2/Provider'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {useRouter} from 'next/navigation'
import type {ReactNode} from 'react'

import type {Locale} from '@/lib/i18n/config'
import {useTheme} from '@/components/theme-provider'

declare module '@react-spectrum/s2/Provider' {
    interface RouterConfig {
        routerOptions: NonNullable<Parameters<ReturnType<typeof useRouter>['push']>[1]>
    }
}

const page = style({minHeight: 'screen'})

export default function StudioSpectrumProvider({
    lang,
    children,
}: {
    lang: Locale
    children: ReactNode
}): React.JSX.Element {
    const router = useRouter()
    const {resolvedTheme, hydrated} = useTheme()
    return (
        <Provider
            background="base"
            colorScheme={hydrated ? resolvedTheme : undefined}
            locale={lang === 'de' ? 'de-DE' : 'en-US'}
            router={{navigate: (href, options) => router.push(href, options)}}
            styles={page}
        >
            {children}
        </Provider>
    )
}
