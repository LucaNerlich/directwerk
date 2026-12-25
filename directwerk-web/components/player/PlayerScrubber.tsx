'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {formatPlaybackClock} from '@/lib/player/formatPlaybackClock'

/**
 * Seekable progress control shared by the episode detail player and the
 * site-wide mini-player.
 */
export default function PlayerScrubber({
    currentTime,
    duration,
    onSeek,
    seekLabel,
}: {
    currentTime: number
    duration: number
    onSeek: (seconds: number) => void
    seekLabel: string
}): React.JSX.Element {
    const max = duration > 0 ? duration : 0
    const value = max > 0 ? Math.min(currentTime, max) : 0
    const percent = max > 0 ? (value / max) * 100 : 0

    return (
        <div className={style({display: 'flex', width: 'full', minWidth: 0, alignItems: 'center', gap: 8})}>
            <span className={style({width: 40, flexShrink: 0, fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                {formatPlaybackClock(value)}
            </span>
            <input
                aria-label={seekLabel}
                aria-valuemax={Math.round(max)}
                aria-valuemin={0}
                aria-valuenow={Math.round(value)}
                className={'dw-player-scrubber ' + style({minWidth: 0, flexGrow: 1, flexBasis: 0})}
                max={max > 0 ? max : 1}
                min={0}
                onChange={(event) => {
                    onSeek(Number(event.currentTarget.value))
                }}
                step={0.1}
                style={{'--dw-scrub-pct': `${percent}%`} as React.CSSProperties}
                type="range"
                value={value}
            />
            <span className={style({width: 40, flexShrink: 0, textAlign: 'end', fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                {formatPlaybackClock(max)}
            </span>
        </div>
    )
}
