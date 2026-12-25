'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Skeleton} from '@directwerk/ui/components/skeleton'

import {useDictionary} from '@/lib/i18n/LocaleProvider'
const grid2 = style({display: 'grid', gap: 20, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})
const grid3 = style({display: 'grid', gap: 20, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)'}})

/**
 * Renders a loading placeholder for a bordered list panel.
 *
 * @param rows - The number of placeholder rows to display; defaults to 4.
 * @returns The list panel skeleton.
 */
export function ListPanelSkeleton({
    rows = 4,
}: {
    rows?: number
}): React.JSX.Element {
    return (
        <div className={style({overflow: 'hidden', borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300'})}>
            {Array.from({length: rows}, (_, index) => (
                <div
                    className={style({display: 'flex', alignItems: 'center', gap: 16, borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', paddingX: 16, paddingY: 16})}
                    key={index}
                >
                    <div className={style({minWidth: 0, flexGrow: 1, flexBasis: 0, display: 'flex', flexDirection: 'column', gap: 8})}>
                        <Skeleton className={style({height: 16, width: '66.667%'})} />
                        <Skeleton className={style({height: 12, width: '50%'})} />
                    </div>
                    <Skeleton className={style({height: 32, width: 80})} />
                </div>
            ))}
        </div>
    )
}

/**
 * Renders a responsive grid of card-shaped loading placeholders.
 *
 * @param cards - The number of cards to render
 * @param columns - The number of columns at large screen sizes
 */
export function CardGridSkeleton({
    cards = 4,
    columns = 2,
}: {
    cards?: number
    columns?: 2 | 3
}): React.JSX.Element {
    const gridClass = columns === 3 ? grid3 : grid2

    return (
        <div className={gridClass}>
            {Array.from({length: cards}, (_, index) => (
                <div className={style({display: 'flex', flexDirection: 'column', gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', padding: 20})} key={index}>
                    <Skeleton className={style({height: 20, width: 64})} />
                    <Skeleton className={style({height: 24, width: '80%'})} />
                    <Skeleton className={style({height: 16, width: 'full'})} />
                    <Skeleton className={style({height: 16, width: '66.667%'})} />
                </div>
            ))}
        </div>
    )
}

export function HeroSkeleton(): React.JSX.Element {
    return (
        <div className={style({marginX: 'auto', display: 'grid', maxWidth: 1152, alignItems: 'center', gap: 40, paddingY: 40, gridTemplateColumns: {default: 'auto', lg: 'repeat(2, 1fr)'}})}>
            <div className={style({display: 'flex', flexDirection: 'column', gap: 16, borderRadius: 'xl', padding: {default: 24, sm: 32}}) + ' dw-glass'}>
                <Skeleton className={style({height: 64, width: 160})} />
                <Skeleton className={style({height: 48, width: '80%'})} />
                <Skeleton className={style({height: 64, width: 'full'})} />
                <div className={style({display: 'flex', gap: 12})}>
                    <Skeleton className={style({height: 44, width: 160})} />
                    <Skeleton className={style({height: 44, width: 144})} />
                </div>
            </div>
            <Skeleton className={style({aspectRatio: {default: '4 / 5', sm: '1 / 1'}, width: 'full', borderRadius: 'xl'})} />
        </div>
    )
}

export function DetailSkeleton(): React.JSX.Element {
    const {common} = useDictionary()
    return (
        <div className={style({maxWidth: 768, display: 'flex', flexDirection: 'column', gap: 24})} aria-label={common.loadingContent}>
            <div className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                <Skeleton className={style({height: 20, width: 96})} />
                <Skeleton className={style({height: 36, width: '75%'})} />
                <Skeleton className={style({height: 16, width: '50%'})} />
            </div>
            <div className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                <Skeleton className={style({height: 16, width: 'full'})} />
                <Skeleton className={style({height: 16, width: 'full'})} />
                <Skeleton className={style({height: 16, width: '66.667%'})} />
            </div>
            <div className={style({borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', padding: 20})}>
                <Skeleton className={style({height: 24, width: 96})} />
                <Skeleton className={style({marginTop: 12, height: 48, width: 'full'})} />
            </div>
        </div>
    )
}
