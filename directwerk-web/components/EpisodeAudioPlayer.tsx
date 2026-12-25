'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Button} from '@directwerk/ui/components/button'

import {PauseGlyph, PlayGlyph} from '@/components/player/PlayerIcons'
import PlayerScrubber from '@/components/player/PlayerScrubber'
import {useAudioPlayer, type PlayerTrack} from '@/lib/player/AudioPlayerContext'
import {useDictionary} from '@/lib/i18n/LocaleProvider'

/**
 * Episode-detail controls that drive the site-wide audio element. Starting
 * playback here keeps audio alive when the listener leaves the detail route.
 */
export default function EpisodeAudioPlayer({
    track,
}: {
    track: PlayerTrack
}): React.JSX.Element {
    const {catalog} = useDictionary()
    const {track: active, isPlaying, currentTime, duration, playTrack, togglePlay, seek} =
        useAudioPlayer()

    const isThisTrack = active?.slug === track.slug
    const showingPlaying = isThisTrack && isPlaying

    function handlePrimary(): void {
        // Pause while playing even if this page's entitled URL rotated
        // (fresh presign vs the loaded src) — do not re-arm Umami mid-play.
        // Same slug paused + rotated URL still reloads via playTrack below.
        if (
            isThisTrack &&
            (isPlaying || active?.audioUrl === track.audioUrl)
        ) {
            togglePlay()
            return
        }
        playTrack(track)
    }

    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
            <div className={style({display: 'flex', alignItems: 'center', gap: 12})}>
                <Button
                    aria-label={
                        showingPlaying ? catalog.playerPause : catalog.playerPlay
                    }
                    className={style({size: 48, flexShrink: 0, borderRadius: 'full'})}
                    onClick={handlePrimary}
                    size="icon-lg"
                    type="button"
                    variant="default"
                >
                    {showingPlaying ? (
                        <PauseGlyph className={style({size: 20})} />
                    ) : (
                        <PlayGlyph className={style({size: 20})} />
                    )}
                </Button>
                <p className={style({minWidth: 0, flexGrow: 1, flexBasis: 0, truncate: true, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                    {isThisTrack
                        ? showingPlaying
                            ? catalog.playerNowPlaying
                            : catalog.playerPaused
                        : catalog.playerReady}
                </p>
            </div>
            {isThisTrack ? (
                <PlayerScrubber
                    currentTime={currentTime}
                    duration={duration}
                    onSeek={seek}
                    seekLabel={catalog.playerSeek}
                />
            ) : null}
        </div>
    )
}
