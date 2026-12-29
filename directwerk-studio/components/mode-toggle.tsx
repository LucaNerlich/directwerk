'use client'

import {Button} from '@react-spectrum/s2/Button'
import BrightnessContrast from '@react-spectrum/s2/icons/BrightnessContrast'
import Lighten from '@react-spectrum/s2/icons/Lighten'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useTheme} from '@directwerk/ui/components/theme-provider'

const toggleStyle = style({minWidth: 0, flexGrow: 1, flexBasis: 0})

export default function ModeToggle({
    className,
}: {
    className?: string
}): React.JSX.Element {
    const dict = useDictionary()
    const {resolvedTheme, setTheme} = useTheme()
    const isDark = resolvedTheme === 'dark'
    const label = isDark ? dict.shell.themeToLight : dict.shell.themeToDark

    return (
        <Button
            aria-label={label}
            fillStyle="outline"
            onPress={() => setTheme(isDark ? 'light' : 'dark')}
            size="S"
            styles={toggleStyle}
            UNSAFE_className={className}
            variant="secondary"
        >
            {isDark ? <BrightnessContrast aria-hidden="true" /> : <Lighten aria-hidden="true" />}
        </Button>
    )
}
