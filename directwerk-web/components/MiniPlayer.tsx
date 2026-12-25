'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Image from 'next/image'
import Link from 'next/link'

import {Button} from '@directwerk/ui/components/button'
import {isAllowedFeedUrl} from '@directwerk/api/validation/primitives'

import {CloseGlyph, PauseGlyph, PlayGlyph} from '@/components/player/PlayerIcons'
import PlayerScrubber from '@/components/player/PlayerScrubber'
import {useAudioPlayer} from '@/lib/player/AudioPlayerContext'
import {useDictionary} from '@/lib/i18n/LocaleProvider'

/**
 * Fixed site-wide bar so audio keeps playing across App Router navigations.
 * Renders nothing until a track is loaded; dismiss clears the session player.
 */
export default function MiniPlayer(): React.JSX.Element | null {
    const {catalog} = useDictionary()
    const {track, isPlaying, currentTime, duration, togglePlay, seek, dismiss} =
        useAudioPlayer()

    if (track === null) {
        return null
    }

    const coverOk =
        track.coverImageUrl !== null && isAllowedFeedUrl(track.coverImageUrl)

    return (
        <div
            aria-label={catalog.miniPlayerLabel}
            className={'dw-mini-player ' + style({position: 'fixed', insetX: 0, bottom: 0, zIndex: 50, borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', paddingX: {default: 12, sm: 16}, paddingY: 8})}
            data-dw-mini-player=""
            role="region"
        >
            <div className={style({marginX: 'auto', display: 'flex', maxWidth: 1152, alignItems: 'center', gap: 12})}>
                {coverOk ? (
                    <Image
                        alt=""
                        className={style({size: 44, flexShrink: 0, borderRadius: 'default', objectFit: 'cover'})}
                        height={44}
                        src={track.coverImageUrl!}
                        width={44}
                    />
                ) : (
                    <div
                        aria-hidden="true"
                        className={style({size: 44, flexShrink: 0, borderRadius: 'default', backgroundColor: 'neutral-subtle'})}
                    />
                )}
                <div className={style({minWidth: 0, flexGrow: 1, flexBasis: 0})}>
                    <Link
                        className={style({display: 'block', truncate: true, fontSize: 'body-sm', fontWeight: 'medium', color: 'neutral'})}
                        href={track.href}
                    >
                        {track.title}
                    </Link>
                    <PlayerScrubber
                        currentTime={currentTime}
                        duration={duration}
                        onSeek={seek}
                        seekLabel={catalog.playerSeek}
                    />
                </div>
                <Button
                    aria-label={isPlaying ? catalog.playerPause : catalog.playerPlay}
                    className={style({size: 44, flexShrink: 0, borderRadius: 'full'})}
                    onClick={togglePlay}
                    size="icon-lg"
                    type="button"
                    variant="default"
                >
                    {isPlaying ? (
                        <PauseGlyph className={style({size: 20})} />
                    ) : (
                        <PlayGlyph className={style({size: 20})} />
                    )}
                </Button>
                <Button
                    aria-label={catalog.playerDismiss}
                    className={style({size: 40, flexShrink: 0})}
                    onClick={dismiss}
                    size="icon"
                    type="button"
                    variant="ghost"
                >
                    <CloseGlyph className={style({size: 16})} />
                </Button>
            </div>
        </div>
    )
}
