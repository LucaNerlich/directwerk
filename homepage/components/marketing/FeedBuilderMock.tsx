'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useState} from 'react'

import {useCopyToClipboard} from '@directwerk/ui/hooks/use-copy-to-clipboard'

import type {Dictionary} from '@/lib/i18n/get-dictionary'

/** Builds a feed URL containing the selected formats as query parameters. */
function buildFeedUrl(selected: ReadonlySet<string>): string {
    const params = [...selected]
        .map((format) => `format=${encodeURIComponent(format)}`)
        .join('&')
    return `https://deine-show.directwerk.org/feeds/deine-show/u/dein-token.xml${params.length > 0 ? `?${params}` : ''}`
}

export default function FeedBuilderMock({
    copy,
}: {
    copy: Dictionary['feedBuilder']
}): React.JSX.Element {
    const formats = copy.formats
    const [selected, setSelected] = useState<ReadonlySet<string>>(
        () => new Set<string>(formats[0] ? [formats[0]] : []),
    )
    const {state, copy: copyToClipboard, reset} = useCopyToClipboard()

    function toggle(format: string): void {
        setSelected((previous) => {
            const next = new Set(previous)
            if (next.has(format)) {
                next.delete(format)
            } else {
                next.add(format)
            }
            return next
        })
        reset()
    }

    const formatCountLabel =
        selected.size === 0
            ? copy.urlAllFormats
            : copy.urlSelectedFormats
                  .replace('{selected}', String(selected.size))
                  .replace('{total}', String(formats.length))

    return (
        <div className={style({borderRadius: 'xl', padding: {default: 24, sm: 32}}) + ' dw-glass'}>
            <p className={style({fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                {copy.eyebrow}
            </p>
            <p className={style({marginTop: 12, fontSize: 'heading-lg', fontWeight: 'bold'})}>{copy.title}</p>
            <fieldset className={style({marginTop: 24})}>
                <legend className={style({fontSize: 'body-sm', fontWeight: 'medium'})}>{copy.legend}</legend>
                <div className={style({marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8})}>
                    {formats.map((format) => {
                        const active = selected.has(format)
                        return (
                            <button
                                aria-pressed={active}
                                className={
                                    active
                                        ? style({borderRadius: 'full', backgroundColor: 'accent', paddingX: 16, paddingY: 8, fontSize: 'body-sm', fontWeight: 'medium', color: 'white'})
                                        : style({borderRadius: 'full', paddingX: 16, paddingY: 8, fontSize: 'body-sm', fontWeight: 'medium'}) + ' dw-glass-chip'
                                }
                                key={format}
                                onClick={() => toggle(format)}
                                type="button"
                            >
                                {format}
                            </button>
                        )
                    })}
                </div>
            </fieldset>
            <div className={style({marginTop: 24, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', padding: 16, backgroundColor: 'layer-1'})}>
                <p className={style({fontSize: 'ui-xs', fontWeight: 'medium', color: 'neutral-subdued'})}>
                    {copy.urlLabel} {formatCountLabel}:
                </p>
                <p className={style({marginTop: 8, wordBreak: 'break-all', fontFamily: 'code', fontSize: 'ui-xs'})} role="status">
                    {buildFeedUrl(selected)}
                </p>
                <button
                    className={style({marginTop: 12, borderRadius: 'full', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', paddingX: 16, paddingY: 4, fontSize: 'body-sm', fontWeight: 'medium'})}
                    onClick={() => void copyToClipboard(buildFeedUrl(selected))}
                    type="button"
                >
                    {state === 'copied' ? copy.copied : copy.copyUrl}
                </button>
            </div>
            <p className={style({marginTop: 16, fontSize: 'ui-xs', color: 'neutral-subdued'})}>{copy.footnote}</p>
        </div>
    )
}
