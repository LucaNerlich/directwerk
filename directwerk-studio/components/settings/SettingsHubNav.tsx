'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import SettingsTabs from '@/components/settings/SettingsTabs'

export default function SettingsHubNav({
    children,
}: {
    children: React.ReactNode
}): React.JSX.Element {
    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 24})}>
            <SettingsTabs />
            {children}
        </div>
    )
}
