'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Card, CardContent} from '@directwerk/ui/components/card'
import {Input} from '@directwerk/ui/components/input'
import SectionHeader from '@directwerk/ui/components/section-header'

import MediaLibraryPicker from '@/components/media/MediaLibraryPicker'
import UploadProgress from '@/components/media/UploadProgress'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {mediaLimitLabelFor, type ResolvedMediaLimits} from '@/lib/media/limits'

/**
 * Episode-only audio attach UI.
 * Intentionally isolated so later layers (#731 attach/save/redirect) can patch
 * this field without touching the shared editor shell.
 */
export default function EpisodeAudioField({
    hasAudio,
    audioAssetId,
    audioFilename,
    audioPreviewUrl,
    audioPreviewError,
    audioReady,
    audioStatusKnown,
    limits,
    controlsDisabled,
    isUploading,
    uploadProgress,
    showLibraryPicker,
    onAuthRequired,
    onUpload,
    onSelectFromLibrary,
}: {
    hasAudio: boolean
    audioAssetId: number | null
    audioFilename: string | null
    audioPreviewUrl: string | null
    audioPreviewError: string | null
    audioReady: boolean
    audioStatusKnown: boolean
    limits: ResolvedMediaLimits
    controlsDisabled: boolean
    isUploading: boolean
    uploadProgress: {file: File; progress: number} | null
    showLibraryPicker: boolean
    onAuthRequired: () => void
    onUpload: (file: File | null) => Promise<void>
    onSelectFromLibrary: (asset: {
        id: number
        originalFilename?: string | null
    }) => Promise<void>
}): React.JSX.Element {
    const dict = useDictionary()
    const displayedFilename =
        uploadProgress?.file.name ??
        audioFilename ??
        (audioAssetId !== null ? `Asset #${audioAssetId}` : null)

    return (
        <Card>
            <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 16})}>
                <SectionHeader
                    as="h3"
                    description={dict.podcast.pflichtFeedHochladenMediathekWaehlen}
                    title="Audio"
                />
                {hasAudio ? (
                    <>
                        <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} role="status">
                            {audioStatusKnown
                                ? audioReady
                                    ? 'Audio bereit.'
                                    : 'Audio wird noch verarbeitet…'
                                : 'Audio-Status wird geladen…'}
                        </p>
                        {displayedFilename !== null ? (
                            <p
                                className={style({truncate: true, fontSize: 'body-sm', fontWeight: 'medium'})}
                                title={displayedFilename}
                            >
                                {displayedFilename}
                            </p>
                        ) : null}
                        {audioPreviewUrl !== null ? (
                            <audio
                                className={style({width: 'full', maxWidth: 'full'})}
                                controls
                                preload="metadata"
                                src={audioPreviewUrl}
                            >
                                Audio-Wiedergabe wird nicht unterstützt.
                            </audio>
                        ) : audioPreviewError !== null ? (
                            <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} role="alert">
                                {audioPreviewError}
                            </p>
                        ) : (
                            <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                                Vorschau wird geladen…
                            </p>
                        )}
                    </>
                ) : (
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                        Vor dem Veröffentlichen muss Audio hochgeladen werden.
                    </p>
                )}
                <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                    <span>{hasAudio ? 'Audio ersetzen' : 'Audio-Datei'}</span>
                    <Input
                        type="file"
                        accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/ogg,audio/webm,.mp3,.m4a,.wav,.ogg,.webm"
                        disabled={controlsDisabled}
                        onChange={(event) => {
                            const file = event.target.files?.[0] ?? null
                            void onUpload(file)
                            event.target.value = ''
                        }}
                    />
                    <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                        Max. {mediaLimitLabelFor(limits, 'AUDIO')}.
                    </span>
                </label>
                {showLibraryPicker ? (
                    <MediaLibraryPicker
                        assetType="AUDIO"
                        disabled={controlsDisabled}
                        label={
                            hasAudio
                                ? dict.podcast.audioMediathekErsetzen
                                : dict.podcast.audioMediathek
                        }
                        onAuthRequired={onAuthRequired}
                        onSelect={(asset) => {
                            void onSelectFromLibrary(asset)
                        }}
                        selectedId={audioAssetId}
                    />
                ) : null}
                {isUploading && uploadProgress === null ? (
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>Upload läuft…</p>
                ) : null}
                {uploadProgress !== null ? (
                    <UploadProgress
                        file={uploadProgress.file}
                        progress={uploadProgress.progress}
                    />
                ) : null}
            </CardContent>
        </Card>
    )
}
