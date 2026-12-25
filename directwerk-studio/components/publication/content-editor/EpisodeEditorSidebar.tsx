'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Card, CardContent} from '@directwerk/ui/components/card'
import {Input} from '@directwerk/ui/components/input'
import SectionHeader from '@directwerk/ui/components/section-header'

import CoverImageField from '@/components/publication/content-editor/CoverImageField'
import EpisodeAudioField from '@/components/publication/content-editor/EpisodeAudioField'
import FormatCategoryPicker from '@/components/publication/FormatCategoryPicker'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import type {CategorySummary, FormatSummary} from '@directwerk/api/types'
import type {ResolvedMediaLimits} from '@/lib/media/limits'

/** Episode-only sidebar fields: audio, cover, episode number, enclosure, tags. */
export default function EpisodeEditorSidebar({
    title,
    hasAudio,
    audioAssetId,
    audioFilename,
    audioPreviewUrl,
    audioPreviewError,
    audioReady,
    audioStatusKnown,
    audioLimits,
    coverLimits,
    isUploading,
    uploadProgress,
    coverAssetId,
    coverPreviewUrl,
    coverUploadProgress,
    episodeNumber,
    storedEpisodeNumber,
    enclosureEnabled,
    showEnclosure,
    showClassification,
    availableFormats,
    availableCategories,
    selectedFormatIds,
    selectedCategoryIds,
    controlsDisabled,
    isEnclosureSaving,
    showLibraryPicker,
    onAuthRequired,
    onAudioUpload,
    onAudioFromLibrary,
    onCoverUpload,
    onCoverSelect,
    onCoverClear,
    onEpisodeNumberChange,
    onEnclosureChange,
    onFormatChange,
    onCategoryChange,
}: {
    title: string
    hasAudio: boolean
    audioAssetId: number | null
    audioFilename: string | null
    audioPreviewUrl: string | null
    audioPreviewError: string | null
    audioReady: boolean
    audioStatusKnown: boolean
    audioLimits: ResolvedMediaLimits
    coverLimits: ResolvedMediaLimits
    isUploading: boolean
    uploadProgress: {file: File; progress: number} | null
    coverAssetId: number | null
    coverPreviewUrl: string | null
    coverUploadProgress: {file: File; progress: number} | null
    episodeNumber: string
    storedEpisodeNumber: number | null
    enclosureEnabled: boolean
    showEnclosure: boolean
    showClassification: boolean
    availableFormats: FormatSummary[]
    availableCategories: CategorySummary[]
    selectedFormatIds: Set<number>
    selectedCategoryIds: Set<number>
    controlsDisabled: boolean
    isEnclosureSaving: boolean
    showLibraryPicker: boolean
    onAuthRequired: () => void
    onAudioUpload: (file: File | null) => Promise<void>
    onAudioFromLibrary: (asset: {
        id: number
        originalFilename?: string | null
    }) => Promise<void>
    onCoverUpload: (file: File | null) => Promise<void>
    onCoverSelect: (assetId: number) => void
    onCoverClear: () => void
    onEpisodeNumberChange: (value: string) => void
    onEnclosureChange: (enabled: boolean) => void
    onFormatChange: (ids: Set<number>) => void
    onCategoryChange: (ids: Set<number>) => void
}): React.JSX.Element {
    const dict = useDictionary()

    return (
        <>
            <EpisodeAudioField
                hasAudio={hasAudio}
                audioAssetId={audioAssetId}
                audioFilename={audioFilename}
                audioPreviewUrl={audioPreviewUrl}
                audioPreviewError={audioPreviewError}
                audioReady={audioReady}
                audioStatusKnown={audioStatusKnown}
                limits={audioLimits}
                controlsDisabled={controlsDisabled}
                isUploading={isUploading}
                uploadProgress={uploadProgress}
                showLibraryPicker={showLibraryPicker}
                onAuthRequired={onAuthRequired}
                onUpload={onAudioUpload}
                onSelectFromLibrary={onAudioFromLibrary}
            />
            <CoverImageField
                title="Titelbild (RSS)"
                description={dict.podcast.feedFolgenCoverGenutztOhneEigenes}
                previewUrl={coverPreviewUrl}
                previewAlt={
                    title.trim().length > 0 ? `Cover: ${title}` : 'Folgen-Cover'
                }
                assetId={coverAssetId}
                limits={coverLimits}
                disabled={controlsDisabled}
                showLibraryPicker={showLibraryPicker}
                libraryLabel={dict.podcast.titelbildMediathek}
                uploadLabel="Titelbild hochladen"
                replaceLabel="Titelbild ersetzen"
                onAuthRequired={onAuthRequired}
                onUpload={onCoverUpload}
                onSelectFromLibrary={onCoverSelect}
                onClear={onCoverClear}
                uploadProgress={coverUploadProgress}
            />
            <Card>
                <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 16})}>
                    <SectionHeader
                        as="h3"
                        description={dict.podcast.nummerFeedAufnahmeKategorien}
                        title="Einordnung"
                    />
                    <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                        <span>Folgennummer</span>
                        <Input
                            disabled={controlsDisabled}
                            min={1}
                            onChange={(event) => {
                                onEpisodeNumberChange(event.target.value)
                            }}
                            type="number"
                            value={episodeNumber}
                        />
                        <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                            Optional. Bestimmt die Reihenfolge im Feed.
                        </span>
                        {episodeNumber.trim() === '' && storedEpisodeNumber !== null ? (
                            <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                                Eine gespeicherte Nummer bleibt erhalten, wenn das Feld leer
                                gespeichert wird.
                            </span>
                        ) : null}
                    </label>
                    {showEnclosure ? (
                        <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                            <span className={style({display: 'flex', cursor: 'pointer', alignItems: 'center', gap: 8})}>
                                <Input
                                    checked={enclosureEnabled}
                                    className={style({size: 16, flexShrink: 0})}
                                    disabled={controlsDisabled || isEnclosureSaving}
                                    onChange={(event) => {
                                        onEnclosureChange(event.target.checked)
                                    }}
                                    type="checkbox"
                                />
                                Audio im Feed (Enclosure)
                            </span>
                            <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                                Ausgeschaltet bleibt die Folge im Feed ohne Audiodatei.
                            </span>
                        </label>
                    ) : null}
                    {showClassification ? (
                        <FormatCategoryPicker
                            categories={availableCategories}
                            disabled={controlsDisabled}
                            formats={availableFormats}
                            onCategoryChange={onCategoryChange}
                            onFormatChange={onFormatChange}
                            selectedCategoryIds={selectedCategoryIds}
                            selectedFormatIds={selectedFormatIds}
                        />
                    ) : null}
                </CardContent>
            </Card>
        </>
    )
}
