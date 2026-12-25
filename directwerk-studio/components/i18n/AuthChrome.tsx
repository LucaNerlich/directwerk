'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import type {ReactNode} from 'react'

import LanguageSwitcher from '@/components/i18n/LanguageSwitcher'

/** Auth layout chrome: language switcher in the top-right corner. */
export default function AuthChrome({children}: {children: ReactNode}): React.JSX.Element {
    return (
        <div className={style({position: 'relative', minHeight: 'screen'})}>
            <div className={style({position: 'absolute', insetEnd: 16, top: 16, zIndex: 10})}>
                <LanguageSwitcher />
            </div>
            {children}
        </div>
    )
}
