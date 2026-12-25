'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import PageStack from '@directwerk/ui/components/page-stack'
import {Skeleton} from '@directwerk/ui/components/skeleton'

import {useDictionary} from '@/lib/i18n/LocaleProvider'

export default function AccountLoading(): React.JSX.Element {
    const {common} = useDictionary()
    return (
        <PageStack className="dw-page-container">
            <div aria-busy="true" aria-label={common.loadingAccount} role="status" className={style({display: 'flex', flexDirection: 'column', gap: 24})}>
                <div className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', sm: 'repeat(3, 1fr)'}})}>
                    {Array.from({length: 3}, (_, index) => (
                        <div className={style({display: 'flex', flexDirection: 'column', gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', padding: 20})} key={index}>
                            <Skeleton className={style({height: 16, width: 96})} />
                            <Skeleton className={style({height: 28, width: 64})} />
                            <Skeleton className={style({height: 12, width: 'full'})} />
                        </div>
                    ))}
                </div>
                <Skeleton className={style({height: 160, width: 'full', borderRadius: 'xl'})} />
            </div>
        </PageStack>
    )
}
