'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import type {ReactNode} from 'react'

import PageStack from '@directwerk/ui/components/page-stack'

import PublicationDangerZone from '@/components/publication/PublicationDangerZone'
import PublicationEditorLayout from '@/components/publication/PublicationEditorLayout'
import PublishedLinksPanel from '@/components/publication/PublishedLinksPanel'
import {scheduleValidationMessage} from '@/lib/publication/schedule'
import type {ContentEditorModel} from '@/components/publication/content-editor/types'
import type {PublicationAction, PublicationStatus} from '@directwerk/api/types'

/** A new, unsaved item is a draft: edit, publish after saving, or schedule. */
const NEW_PUBLICATION_ACTIONS: PublicationAction[] = ['EDIT', 'PUBLISH', 'SCHEDULE']

/**
 * Parameterised publication editor shell shared by articles and episodes.
 * Content-type deltas (API, labels, preflight, type-only fields) come from the
 * model/descriptor; this component owns layout wiring, workflow actions, and
 * the danger zone.
 */
export default function PublicationContentEditor<
    T extends {
        id: number
        status: PublicationStatus
        slug: string
        title: string
        createdBy?: number | null
        hasWorkingDraft?: boolean
        availableActions?: PublicationAction[]
    },
>({model}: {model: ContentEditorModel<T>}): React.JSX.Element {
    const {descriptor} = model

    if (model.isLoading) {
        return (
            <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">
                {descriptor.labels.loadingMessage}
            </p>
        )
    }

    if (model.gate !== null) {
        return <>{model.gate}</>
    }

    const readOnly = !model.desk.canEdit
    const status = model.publication?.status ?? 'DRAFT'
    const previewUrlHint =
        model.publication?.status === 'PUBLISHED'
            ? descriptor.labels.previewUrlHintLive
            : descriptor.labels.previewUrlHintDraft

    const layout = (
        <PublicationEditorLayout
            kind={descriptor.kind}
            status={status}
            availableActions={model.publication?.availableActions ?? NEW_PUBLICATION_ACTIONS}
            title={model.title}
            body={model.body}
            accessPolicy={model.accessPolicy}
            slug={model.slug}
            excerpt={model.excerpt}
            seoDescription={model.seoDescription}
            requiredLevelSortOrder={model.requiredLevelSortOrder}
            onRequiredLevelChange={model.onRequiredLevelChange}
            isDirty={model.isDirty}
            previewImageUrl={model.previewImageUrl}
            previewImageAlt={descriptor.labels.coverAlt(model.title)}
            previewExcerpt={model.previewExcerpt}
            previewUrl={model.previewUrl}
            previewUrlHint={previewUrlHint}
            onAuthRequired={model.onAuthRequired}
            onTitleChange={model.onTitleChange}
            onBodyChange={model.onBodyChange}
            onAccessPolicyChange={model.onAccessPolicyChange}
            onSlugChange={model.onSlugChange}
            onExcerptChange={model.onExcerptChange}
            onSeoDescriptionChange={model.onSeoDescriptionChange}
            slugTaken={model.slugTaken}
            isSaving={model.busy}
            saveHint={model.saveHint}
            errorMessage={model.errorMessage}
            canPublish={
                model.publishBlockedReason === null && model.desk.canPublish
            }
            publishBlockedReason={
                model.desk.publishBlockedReason ?? model.publishBlockedReason
            }
            readOnlyReason={readOnly ? model.desk.editBlockedReason : null}
            showNotify={model.showNotify}
            notifySubscribers={model.notifySubscribers}
            onNotifyChange={model.onNotifyChange}
            notifyAudienceHint={model.notifyAudienceHint}
            notifyPreview={model.notifyPreview}
            onRetryNotify={model.onRetryNotify}
            isRetryingNotify={model.isRetryingNotify}
            scheduledAt={model.scheduledAt}
            onScheduledAtChange={(value) => {
                // A correction must clear the previous rejection immediately (#1055 review).
                model.setScheduleValidationError(null)
                model.onScheduledAtChange(value)
            }}
            publishedAt={model.publishedAt}
            onPublishedAtChange={model.onPublishedAtChange}
            publishValidationError={model.publishValidationError}
            scheduleValidationError={model.scheduleValidationError}
            onSave={() => {
                void model.save()
            }}
            onPublish={() => {
                const validation = model.validatePublishedAt()
                if (!validation.valid) {
                    model.setPublishValidationError(validation.message)
                    model.setErrorMessage(validation.message)
                    return
                }
                model.setPublishValidationError(null)
                void model.runWorkflow(
                    (saved) =>
                        descriptor.api.publish(saved.id, {
                            notifySubscribers: model.notifySubscribers,
                            ...(validation.iso !== null
                                ? {publishedAt: validation.iso}
                                : {}),
                        }),
                    {persistTags: true},
                )
            }}
            onSchedule={() => {
                const iso = model.parseScheduledAt()
                const invalid = scheduleValidationMessage(iso)
                if (invalid !== null) {
                    // The server rejects a past instant with an untranslated 409 (#1055).
                    model.setScheduleValidationError(invalid)
                    model.setErrorMessage(invalid)
                    return
                }
                if (iso === null) {
                    return
                }
                model.setScheduleValidationError(null)
                void model.runWorkflow(
                    (saved) =>
                        descriptor.api.schedule(saved.id, {
                            scheduledAt: iso,
                            notifySubscribers: model.notifySubscribers,
                        }),
                    {persistTags: true},
                )
            }}
            onCancelSchedule={() => {
                void model.runWorkflow((saved) =>
                    descriptor.api.cancelSchedule(saved.id),
                )
            }}
            onUnpublish={() => {
                void model.runWorkflow((saved) =>
                    descriptor.api.unpublish(saved.id),
                )
            }}
            onArchive={() => {
                void model.runWorkflow((saved) =>
                    descriptor.api.archive(saved.id),
                )
            }}
            onUnarchive={() => {
                void model.runWorkflow((saved) =>
                    descriptor.api.unarchive(saved.id),
                )
            }}
            hasWorkingDraft={model.publication?.hasWorkingDraft === true}
            onDiscardDraft={() => {
                void model.runWorkflow((saved) =>
                    descriptor.api.discardDraft(saved.id),
                )
            }}
            sidebarExtra={
                <>
                    {model.publishedLinks !== null ? (
                        <PublishedLinksPanel
                            title={descriptor.labels.publishedLinksTitle}
                            links={model.publishedLinks}
                            hint={model.publishedLinksHint}
                        />
                    ) : null}
                    {model.sidebarExtra}
                </>
            }
        />
    )

    const dangerZone =
        model.publicationId !== undefined &&
        model.publication !== null &&
        model.desk.canDelete ? (
            <PublicationDangerZone
                contentLabel={descriptor.labels.contentLabel}
                deleteErrorMessage={descriptor.labels.deleteErrorMessage}
                item={model.publication}
                onDelete={(id) => descriptor.api.delete(id)}
                onDeleted={model.onDeleted}
            />
        ) : null

    const body: ReactNode = (
        <>
            {model.aboveEditor}
            {layout}
            {dangerZone !== null ? (
                model.wrapInPageStack ? (
                    dangerZone
                ) : (
                    <div className={style({marginTop: 24})}>{dangerZone}</div>
                )
            ) : null}
        </>
    )

    if (model.wrapInPageStack) {
        return <PageStack className={style({gap: 24})}>{body}</PageStack>
    }

    return <>{body}</>
}
