'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent} from '@directwerk/ui/components/card'
import {Input} from '@directwerk/ui/components/input'
import SectionHeader from '@directwerk/ui/components/section-header'

import MediaLibraryPicker from '@/components/media/MediaLibraryPicker'
import UploadProgress from '@/components/media/UploadProgress'
import {mediaLimitLabelFor, type ResolvedMediaLimits} from '@/lib/media/limits'

/**
 * Shared cover/hero image card for article and episode editors.
 * Library picker visibility stays content-type-specific (articles always;
 * episodes when DIGITAL_CONTENT is enabled).
 */
export default function CoverImageField({
    title,
    description,
    previewUrl,
    previewAlt,
    assetId,
    limits,
    disabled,
    showLibraryPicker,
    libraryLabel,
    uploadLabel,
    replaceLabel,
    clearLabel = 'Titelbild entfernen',
    onAuthRequired,
    onUpload,
    onSelectFromLibrary,
    onClear,
    uploadProgress,
}: {
    title: string
    description: string
    previewUrl: string | null
    previewAlt: string
    assetId: number | null
    limits: ResolvedMediaLimits
    disabled: boolean
    showLibraryPicker: boolean
    libraryLabel: string
    uploadLabel: string
    replaceLabel: string
    clearLabel?: string
    onAuthRequired: () => void
    onUpload: (file: File | null) => Promise<void>
    onSelectFromLibrary: (assetId: number) => void
    onClear: () => void
    uploadProgress: {file: File; progress: number} | null
}): React.JSX.Element {
    return (
        <Card>
            <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 16})}>
                <SectionHeader as="h3" description={description} title={title} />
                {previewUrl !== null ? (
                    <img
                        alt={previewAlt}
                        className={style({aspectRatio: 'video', width: 'full', borderRadius: 'lg', objectFit: 'cover'})}
                        src={previewUrl}
                    />
                ) : null}
                <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                    <span>{assetId === null ? uploadLabel : replaceLabel}</span>
                    <Input
                        accept="image/png,image/jpeg,image/webp"
                        disabled={disabled}
                        onChange={(event) => {
                            const file = event.target.files?.[0] ?? null
                            void onUpload(file)
                            event.target.value = ''
                        }}
                        type="file"
                    />
                    <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                        Max. {mediaLimitLabelFor(limits, 'IMAGE')}.
                    </span>
                </label>
                {uploadProgress !== null ? (
                    <UploadProgress
                        file={uploadProgress.file}
                        progress={uploadProgress.progress}
                    />
                ) : null}
                {showLibraryPicker ? (
                    <MediaLibraryPicker
                        assetType="IMAGE"
                        requirePublic
                        disabled={disabled}
                        label={libraryLabel}
                        onAuthRequired={onAuthRequired}
                        onSelect={(asset) => {
                            onSelectFromLibrary(asset.id)
                        }}
                        selectedId={assetId}
                    />
                ) : null}
                {assetId !== null ? (
                    <Button
                        disabled={disabled}
                        onClick={onClear}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {clearLabel}
                    </Button>
                ) : null}
            </CardContent>
        </Card>
    )
}
