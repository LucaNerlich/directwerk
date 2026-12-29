'use client'

import {Provider} from '@react-spectrum/s2/Provider'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {useRouter} from 'next/navigation'
import type {ReactNode} from 'react'

import {useOptionalTheme} from '#components/theme-provider'
import type {Locale} from '#lib/locale'

declare module '@react-spectrum/s2/Provider' {
    interface RouterConfig {
        routerOptions: NonNullable<Parameters<ReturnType<typeof useRouter>['push']>[1]>
    }
}

const page = style({minHeight: 'screen'})

export default function SpectrumProvider({
    lang,
    children,
}: {
    lang: Locale
    children: ReactNode
}): React.JSX.Element {
    const router = useRouter()
    const theme = useOptionalTheme()
    return (
        <Provider
            background="base"
            colorScheme={theme?.hydrated ? theme.resolvedTheme : undefined}
            locale={lang === 'de' ? 'de-DE' : 'en-US'}
            router={{navigate: (href, options) => router.push(href, options)}}
            styles={page}
        >
            {children}
        </Provider>
    )
}
