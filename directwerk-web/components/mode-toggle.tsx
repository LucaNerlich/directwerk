'use client'

import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Button} from '@directwerk/ui/components/button'
import BrightnessContrast from '@react-spectrum/s2/icons/BrightnessContrast'
import Lighten from '@react-spectrum/s2/icons/Lighten'

import {useTheme} from '@/components/theme-provider'
import {useDictionary} from '@/lib/i18n/LocaleProvider'

export default function ModeToggle({
    className,
    showLabel = false,
}: {
    className?: string
    showLabel?: boolean
}): React.JSX.Element {
    const dictionary = useDictionary()
    const {resolvedTheme, setTheme} = useTheme()
    const isDark = resolvedTheme === 'dark'
    const label = isDark ? dictionary.nav.themeToLight : dictionary.nav.themeToDark

    return (
        <Button
            aria-label={label}
            className={(showLabel
                ? style({minHeight: 44, width: 'full', justifyContent: 'start', gap: 8})
                : style({size: 44})) + (className ? ` ${className}` : '')}
            onClick={() => {
                setTheme(isDark ? 'light' : 'dark')
            }}
            size={showLabel ? 'default' : 'icon-sm'}
            title={label}
            type="button"
            variant="ghost"
        >
            {isDark ? <BrightnessContrast aria-hidden="true" /> : <Lighten aria-hidden="true" />}
            {showLabel ? <span>{label}</span> : null}
        </Button>
    )
}
