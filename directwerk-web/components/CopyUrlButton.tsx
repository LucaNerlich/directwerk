'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Button} from '@directwerk/ui/components/button'
import {useCopyToClipboard} from '@directwerk/ui/hooks/use-copy-to-clipboard'

import {useDictionary} from '@/lib/i18n/LocaleProvider'

export default function CopyUrlButton({
    url,
    className,
    size = 'sm',
    context,
}: {
    url: string
    className?: string
    size?: 'default' | 'sm' | 'lg' | 'icon'
    context?: string
}): React.JSX.Element {
    const {state, copy} = useCopyToClipboard()
    const {common} = useDictionary()

    return (
        <span className={style({display: 'inline-flex', flexDirection: 'column', gap: 4})}>
            <Button
                aria-label={
                    context === undefined
                        ? undefined
                        : `${state === 'copied' ? common.copied : common.copy} — ${context}`
                }
                className={className}
                onClick={() => {
                    void copy(url)
                }}
                size={size}
                type="button"
                variant="outline"
            >
                {state === 'copied' ? common.copiedExclaim : common.copy}
            </Button>
            <span aria-live="polite" role="status" className="sr-only">
                {state === 'copied' ? common.copySuccessSr : null}
            </span>
            {state === 'failed' ? (
                <span className={style({maxWidth: 220, fontSize: 'ui-xs', color: 'neutral-subdued'})} role="status">
                    {common.copyFailed}
                </span>
            ) : null}
        </span>
    )
}
