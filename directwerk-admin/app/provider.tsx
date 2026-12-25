'use client'

import {Provider} from '@react-spectrum/s2/Provider'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {useRouter} from 'next/navigation'
import type {ReactNode} from 'react'

declare module '@react-spectrum/s2/Provider' {
    interface RouterConfig {
        routerOptions: NonNullable<Parameters<ReturnType<typeof useRouter>['push']>[1]>
    }
}

const page = style({minHeight: 'screen'})

export function ClientProvider({children}: {children: ReactNode}): React.JSX.Element {
    const router = useRouter()
    return (
        <Provider
            background="base"
            locale="en-US"
            router={{
                navigate: (href, options) => router.push(href, options),
            }}
            styles={page}
        >
            {children}
        </Provider>
    )
}
