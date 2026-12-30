'use client'

import Add from '@react-spectrum/s2/icons/Add'
import ChevronRight from '@react-spectrum/s2/icons/ChevronRight'
import Play from '@react-spectrum/s2/icons/Play'
import type {CSSProperties} from 'react'

const inheritColor = {'--iconPrimary': 'currentColor'} as CSSProperties

export function AddIcon(): React.JSX.Element {
    return <Add aria-hidden="true" UNSAFE_style={inheritColor} />
}

export function ChevronRightIcon(): React.JSX.Element {
    return <ChevronRight aria-hidden="true" UNSAFE_style={inheritColor} />
}

export function PlayIcon(): React.JSX.Element {
    return <Play aria-hidden="true" UNSAFE_style={inheritColor} />
}
