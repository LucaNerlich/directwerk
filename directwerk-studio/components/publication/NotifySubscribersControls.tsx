'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

const statusFailed = style({color: 'negative'})
const statusMuted = style({color: 'neutral-subdued'})

import {Button} from '@directwerk/ui/components/button'
import {Checkbox} from '@directwerk/ui/components/checkbox'
import type {ContentNotifyPreview} from '@directwerk/api/types'
import {useDictionary, useLocale} from '@/components/i18n/LocaleProvider'

interface NotifySubscribersControlsProps {
    mode: 'draft' | 'published'
    notifySubscribers: boolean
    onNotifyChange: (value: boolean) => void
    audienceHint: string | null
    preview: ContentNotifyPreview | null
    onRetry?: () => void
    isRetrying?: boolean
    disabled?: boolean
}

function formatWhen(iso: string | null, locale: string): string | null {
    if (iso === null || iso.length === 0) {
        return null
    }
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) {
        return iso
    }
    return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(date)
}

function jobStatusLabel(
    status: string | null,
    dict: {
        notifyJobFailed: string
        notifyJobQueued: string
        notifyJobProcessing: string
        notifyJobCompleted: string
    },
): string | null {
    switch (status) {
        case 'FAILED':
            return dict.notifyJobFailed
        case 'QUEUED':
            return dict.notifyJobQueued
        case 'PROCESSING':
            return dict.notifyJobProcessing
        case 'COMPLETED':
            return dict.notifyJobCompleted
        default:
            return null
    }
}

export default function NotifySubscribersControls({
    mode,
    notifySubscribers,
    onNotifyChange,
    audienceHint,
    preview,
    onRetry,
    isRetrying = false,
    disabled = false,
}: NotifySubscribersControlsProps): React.JSX.Element {
    const dict = useDictionary()
    const pub = dict.publication
    const locale = useLocale()
    const recipients =
        preview !== null
            ? preview.estimatedRecipients === 0
                ? pub.notifyAudienceZero
                : pub.notifyAudienceCount.replace('${count}', String(preview.estimatedRecipients))
            : audienceHint
    const lastSent = formatWhen(preview?.emailNotifiedAt ?? null, locale)
    const statusLabel = jobStatusLabel(preview?.jobStatus ?? null, pub)
    const showRetry = mode === 'published' && preview?.canRetry === true && onRetry !== undefined

    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 8, fontSize: 'body-sm'})}>
            {mode === 'draft' ? (
                <label className={style({display: 'flex', cursor: 'pointer', alignItems: 'start', gap: 8, fontWeight: 'normal'})}>
                    <Checkbox
                        checked={notifySubscribers}
                        className={style({marginTop: 2})}
                        disabled={disabled}
                        onCheckedChange={(checked) => onNotifyChange(checked === true)}
                    />
                    <span>
                        {pub.abonnentenBenachrichtigenBeimVeroeffentlichen}
                        {recipients !== null && recipients.length > 0 ? (
                            <>
                                <br />
                                <span className={style({color: 'neutral-subdued'})}>{recipients}</span>
                            </>
                        ) : null}
                    </span>
                </label>
            ) : (
                <div className={style({display: 'flex', flexDirection: 'column', gap: 4})}>
                    <p className={style({fontWeight: 'medium'})}>{pub.abonnentenBenachrichtigen}</p>
                    {recipients !== null && recipients.length > 0 ? (
                        <p className={style({color: 'neutral-subdued'})}>{recipients}</p>
                    ) : null}
                    {lastSent !== null ? (
                        <p className={style({color: 'neutral-subdued'})}>
                            {pub.notifyLastSent.replace('${when}', lastSent)}
                        </p>
                    ) : null}
                    {statusLabel !== null ? (
                        <p
                            className={
                                preview?.jobStatus === 'FAILED' ? statusFailed : statusMuted
                            }
                            role={preview?.jobStatus === 'FAILED' ? 'alert' : 'status'}
                        >
                            {statusLabel}
                            {preview?.jobStatus === 'FAILED' &&
                            preview.lastError !== null &&
                            preview.lastError.length > 0
                                ? `: ${preview.lastError}`
                                : null}
                        </p>
                    ) : null}
                    {preview?.notifyAvailable === false ? (
                        <p className={style({color: 'neutral-subdued'})}>{pub.notifyUnavailable}</p>
                    ) : null}
                    {showRetry ? (
                        <Button
                            disabled={disabled || isRetrying}
                            onClick={onRetry}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {isRetrying
                                ? pub.notifyRetrying
                                : preview?.emailNotifiedAt === null
                                  ? pub.notifySendNow
                                  : pub.notifyRetry}
                        </Button>
                    ) : null}
                </div>
            )}
        </div>
    )
}
