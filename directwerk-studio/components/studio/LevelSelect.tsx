'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {listPublicLevels} from '@/lib/api/subscriptionApi'
import type {LevelSummary} from '@directwerk/api/types'
import {useCachedTenantQuery} from '@directwerk/api/client/useCachedTenantQuery'
import {getClientTenantHost} from '@directwerk/api/tenant'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'

const PUBLIC_VALUE = ''

interface LevelSelectProps {
    value: number | null
    onChange: (value: number | null) => void
    id?: string
    disabled?: boolean
}

/** `sortOrder` value; `null` = no floor (public). */
export default function LevelSelect({
    value,
    onChange,
    id,
    disabled,
}: LevelSelectProps): React.JSX.Element {
    const dict = useDictionary()
    const levelsDict = dict.common.levels
    const tenantHost = getClientTenantHost()
    const {data: levels, error, isLoading} = useCachedTenantQuery<LevelSummary[]>(
        (host) => listPublicLevels(),
        {
            namespace: 'public-levels',
            tenantHost,
            fallbackError: levelsDict.stufenKonntenGeladen,
        },
    )

    const resolvedLevels = levels ?? []
    const state = isLoading ? 'loading' : error !== null ? 'error' : 'ready'
    // Review finding on #530: the write path stores 0 for "no floor", so both spellings read
    // as public — otherwise a cleared floor rendered as the nonexistent "Stufe 0".
    const isPublic = value === null || value === 0
    const selectedValue = isPublic ? PUBLIC_VALUE : String(value)
    const hasMissingValue =
        state === 'ready' &&
        !isPublic &&
        !resolvedLevels.some((level) => level.sortOrder === value)
    const selectedLevelLabel = t(levelsDict.stufeSelectedvalue, {selectedValue})

    return (
        <span className={style({display: 'grid', gap: 4})}>
        <select
            className={style({display: 'flex', height: 36, width: 'full', borderRadius: 'default', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-400', backgroundColor: 'transparent', paddingX: 12, fontSize: 'body-sm', boxShadow: 'elevated', outlineStyle: 'none'}) + ' dw-focus-ring'}
            disabled={disabled || state === 'loading' || state === 'error'}
            id={id}
            onChange={(event) => {
                const raw = event.target.value
                onChange(raw === PUBLIC_VALUE ? null : Number.parseInt(raw, 10))
            }}
            value={selectedValue}
        >
            {state === 'loading' ? (
                <option value="">{levelsDict.stufenGeladen}</option>
            ) : state === 'error' ? (
                <>
                    {value !== null ? (
                        <option value={selectedValue}>{selectedLevelLabel}</option>
                    ) : (
                        <option value="">{levelsDict.stufenKonntenGeladen}</option>
                    )}
                </>
            ) : (
                <>
                    <option value="">{levelsDict.oeffentlichKeineMindeststufe}</option>
                    {hasMissingValue ? (
                        <option value={selectedValue}>{selectedLevelLabel}</option>
                    ) : null}
                    {resolvedLevels.map((level) => (
                        <option key={level.id} value={level.sortOrder}>
                            {level.title} ({level.sortOrder})
                        </option>
                    ))}
                </>
            )}
        </select>
        {state === 'error' ? (
            <span className={style({fontSize: 'ui-xs', color: 'negative'})} role="alert">
                {levelsDict.keepSelection}
            </span>
        ) : null}
        </span>
    )
}
