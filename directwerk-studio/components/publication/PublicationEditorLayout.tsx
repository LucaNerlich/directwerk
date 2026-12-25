'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {SLUG_PATTERN} from '@directwerk/api/constants'
import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent} from '@directwerk/ui/components/card'
import {Input} from '@directwerk/ui/components/input'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Textarea} from '@directwerk/ui/components/textarea'

import type {KeyboardEvent, ReactNode} from 'react'
import {useId, useState} from 'react'

import AccessPolicySelect from '@/components/publication/AccessPolicySelect'
import NotifySubscribersControls from '@/components/publication/NotifySubscribersControls'
import PublishConfirmDialog from '@/components/publication/PublishConfirmDialog'
import PublicationStatusBadge from '@/components/publication/PublicationStatusBadge'
import SlugField from '@/components/publication/SlugField'
import LevelSelect from '@/components/studio/LevelSelect'
import {ShowNotesEditor} from '@/lib/dynamic/ShowNotesEditor'
import {rbacErrorMessage} from '@/lib/rbac/access'
import {safeLinkHref} from '@/lib/url/safeUrl'
import type {
    AccessPolicy,
    ContentNotifyPreview,
    PublicationAction,
    PublicationStatus,
} from '@directwerk/api/types'
import {renderContentHtml} from '@directwerk/api/content/renderContentHtml'
import {useDictionary} from '@/components/i18n/LocaleProvider'

const tabStyle = style({
    display: 'inline-flex',
    minHeight: 32,
    cursor: 'default',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 'default',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: {default: 'transparent', isSelected: 'gray-300'},
    paddingX: 12,
    font: 'ui-sm',
    fontWeight: 'medium',
    backgroundColor: {default: 'transparent', isSelected: 'neutral-subtle'},
    color: {default: 'neutral-subdued', isSelected: 'neutral'},
})

interface PublicationEditorLayoutProps {
    kind: 'article' | 'episode'
    status: PublicationStatus
    /** State-valid actions from the API; permissions are applied separately. */
    availableActions: PublicationAction[]
    title: string
    body: string
    accessPolicy: AccessPolicy
    slug?: string
    excerpt?: string
    seoDescription?: string
    requiredLevelSortOrder?: number | null
    onRequiredLevelChange?: (value: number | null) => void
    onTitleChange: (value: string) => void
    onBodyChange: (value: string) => void
    onAccessPolicyChange: (value: AccessPolicy) => void
    onSlugChange?: (value: string) => void
    onExcerptChange?: (value: string) => void
    onSeoDescriptionChange?: (value: string) => void
    slugTaken?: (slug: string) => boolean
    isSaving: boolean
    isDirty?: boolean
    saveHint?: string | null
    errorMessage: string | null
    /** RBAC read-only lock (issue #148): disables fields and workflow actions with reason. */
    readOnlyReason?: string | null
    canPublish?: boolean
    publishBlockedReason?: string | null
    showNotify: boolean
    notifySubscribers: boolean
    onNotifyChange: (value: boolean) => void
    notifyAudienceHint?: string | null
    notifyPreview?: ContentNotifyPreview | null
    onRetryNotify?: () => void
    isRetryingNotify?: boolean
    scheduledAt: string
    onScheduledAtChange: (value: string) => void
    publishedAt: string
    onPublishedAtChange: (value: string) => void
    publishValidationError?: string | null
    scheduleValidationError?: string | null
    backHref?: string
    backLabel?: string
    previewImageUrl?: string | null
    previewImageAlt?: string
    previewExcerpt?: string
    previewUrl?: string | null
    previewUrlHint?: string
    onAuthRequired?: () => void
    onSave: () => void
    onPublish: () => void
    onSchedule: () => void
    onCancelSchedule: () => void
    onUnpublish: () => void
    onArchive: () => void
    onUnarchive: () => void
    /** Staged draft-over-publish overlay on a live PUBLISHED item. */
    hasWorkingDraft?: boolean
    onDiscardDraft?: () => void
    sidebarExtra?: ReactNode
}

/**
 * Renders an editor for article and podcast episode publications.
 *
 * The layout provides content editing, access controls, preview, publication
 * scheduling, subscriber notifications, and status-specific workflow actions.
 * Fields and actions are disabled according to the publication status, save
 * state, permissions, validation results, and slug availability.
 *
 * @param kind - The publication type, either an article or an episode.
 * @param status - The current publication status.
 * @param readOnlyReason - Explains why editing is unavailable, when applicable.
 * @param canPublish - Whether publication is currently permitted.
 * @param publishBlockedReason - Explains why publication is unavailable, when applicable.
 * @param slugTaken - Checks whether a proposed slug is already in use.
 * @param sidebarExtra - Additional content rendered below the publication controls.
 */
export default function PublicationEditorLayout({
    kind,
    status,
    availableActions,
    title,
    body,
    accessPolicy,
    slug,
    excerpt,
    seoDescription,
    requiredLevelSortOrder,
    onRequiredLevelChange,
    onTitleChange,
    onBodyChange,
    onAccessPolicyChange,
    onSlugChange,
    onExcerptChange,
    onSeoDescriptionChange,
    slugTaken,
    isSaving,
    isDirty = false,
    saveHint = null,
    errorMessage,
    readOnlyReason = null,
    canPublish = true,
    publishBlockedReason = null,
    showNotify,
    notifySubscribers,
    onNotifyChange,
    notifyAudienceHint = null,
    notifyPreview = null,
    onRetryNotify,
    isRetryingNotify = false,
    scheduledAt,
    onScheduledAtChange,
    publishedAt,
    onPublishedAtChange,
    publishValidationError = null,
    scheduleValidationError = null,
    backHref,
    backLabel,
    previewImageUrl = null,
    previewImageAlt = '',
    previewExcerpt,
    previewUrl = null,
    previewUrlHint,
    onAuthRequired,
    onSave,
    onPublish,
    onSchedule,
    onCancelSchedule,
    onUnpublish,
    onArchive,
    onUnarchive,
    hasWorkingDraft = false,
    onDiscardDraft,
    sidebarExtra,
}: PublicationEditorLayoutProps): React.JSX.Element {
    const dict = useDictionary()
    const bodyLabel = kind === 'episode' ? 'Shownotes' : 'Text'
    const readOnly = readOnlyReason !== null
    const can = (action: PublicationAction): boolean => availableActions.includes(action)
    const canEditFields = can('EDIT')
    const fieldsDisabled = isSaving || !canEditFields || readOnly
    const publicationLabel = kind === 'episode' ? 'Folge' : 'Beitrag'
    const resolvedBackHref = backHref ?? (kind === 'episode' ? '/podcast/episodes' : '/write/articles')
    const resolvedBackLabel = backLabel ?? (kind === 'episode' ? 'Alle Folgen' : 'Alle Beiträge')
    const [publishDialogOpen, setPublishDialogOpen] = useState(false)
    const [activeTab, setActiveTab] = useState<'write' | 'preview'>('write')
    const tabIdPrefix = useId()
    const writeTabId = `${tabIdPrefix}-write-tab`
    const previewTabId = `${tabIdPrefix}-preview-tab`
    const writePanelId = `${tabIdPrefix}-write-panel`
    const previewPanelId = `${tabIdPrefix}-preview-panel`

    const slugValue = slug?.trim() ?? ''
    const slugInvalid = slugValue.length > 0 && !SLUG_PATTERN.test(slugValue)
    const slugBlocked =
        slug !== undefined &&
        slugTaken !== undefined &&
        slugValue.length > 0 &&
        slugTaken(slugValue)

    const publishDisabled = !canPublish || slugBlocked || slugInvalid
    const blockedReason = slugInvalid
        ? 'Slug: nur Buchstaben, Zahlen und Bindestriche (max. 64 Zeichen).'
        : slugBlocked
          ? 'Slug ist bereits vergeben.'
          : publishBlockedReason
    const isDraft = status === 'DRAFT'
    const isScheduled = status === 'SCHEDULED'
    const isPublished = status === 'PUBLISHED'
    const previewLink = previewUrl !== null ? safeLinkHref(previewUrl) : null
    // Only render when Preview is shown — Write tab typing must not pay this cost.
    // TipTap bodies are HTML; Markdown (MCP/import) is converted then sanitized.
    const sanitizedBody = activeTab === 'preview' ? renderContentHtml(body) : ''

    const handleTabKeyDown = (
        event: KeyboardEvent<HTMLButtonElement>,
        currentTab: 'write' | 'preview',
    ): void => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
            return
        }
        event.preventDefault()
        const nextTab = currentTab === 'write' ? 'preview' : 'write'
        setActiveTab(nextTab)
        document.getElementById(nextTab === 'write' ? writeTabId : previewTabId)?.focus()
    }

    return (
        <PageStack className={style({gap: 0})}>
            <div className={style({position: 'sticky', top: {default: 48, md: 12}, zIndex: 20, borderRadius: 'xl', backgroundColor: 'layer-1', padding: 8, boxShadow: 'elevated'})}>
                <div className={style({marginX: 'auto', display: 'flex', maxWidth: 1152, flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingX: 4})}>
                    <LocaleButtonLink size="sm" variant="ghost" href={resolvedBackHref}>
                        ← {resolvedBackLabel}
                    </LocaleButtonLink>
                    <PublicationStatusBadge status={status} />
                    {isDirty && !isSaving ? (
                        <Badge variant="outline">{dict.common.unsaved}</Badge>
                    ) : null}
                    <p aria-live="polite" className={style({minWidth: 64, fontSize: 'ui-xs', color: 'neutral-subdued'})} role="status">
                        {isSaving ? dict.common.saving : (saveHint ?? '')}
                    </p>
                    <div className={style({marginStart: 'auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                        {canEditFields ? (
                            <Button disabled={isSaving || readOnly} onClick={onSave} size="sm" type="button" variant="outline">
                                {isSaving ? dict.common.saving : dict.common.save}
                            </Button>
                        ) : null}
                        {(can('PUBLISH')) ? (
                            <Button
                                disabled={isSaving || readOnly || publishDisabled}
                                onClick={() => setPublishDialogOpen(true)}
                                size="sm"
                                title={blockedReason ?? undefined}
                                type="button"
                            >
                                {isPublished && hasWorkingDraft
                                    ? 'Änderungen veröffentlichen'
                                    : dict.common.publish}
                            </Button>
                        ) : null}
                        {can('DISCARD_DRAFT') && onDiscardDraft !== undefined ? (
                            <Button
                                disabled={isSaving || readOnly}
                                onClick={onDiscardDraft}
                                size="sm"
                                type="button"
                                variant="outline"
                            >
                                Entwurf verwerfen
                            </Button>
                        ) : null}
                        {can('UNPUBLISH') ? (
                            <Button disabled={isSaving || readOnly} onClick={onUnpublish} size="sm" type="button" variant="outline">
                                {dict.common.withdraw}
                            </Button>
                        ) : null}
                        {can('ARCHIVE') ? (
                            <Button
                                disabled={isSaving || readOnly}
                                onClick={onArchive}
                                size="sm"
                                type="button"
                                variant="outline"
                            >
                                {dict.common.archive}
                            </Button>
                        ) : null}
                        {can('CANCEL_SCHEDULE') ? (
                            <Button disabled={isSaving || readOnly} onClick={onCancelSchedule} size="sm" type="button" variant="outline">
                                {dict.common.cancelSchedule}
                            </Button>
                        ) : null}
                        {can('UNARCHIVE') ? (
                            <Button disabled={isSaving || readOnly} onClick={onUnarchive} size="sm" type="button">
                                {dict.common.restore}
                            </Button>
                        ) : null}
                    </div>
                </div>
            </div>
            <PublishConfirmDialog
                isSaving={isSaving}
                notifyAudienceHint={notifyAudienceHint}
                notifyPreview={notifyPreview}
                notifySubscribers={notifySubscribers}
                onConfirm={() => {
                    setPublishDialogOpen(false)
                    onPublish()
                }}
                onNotifyChange={onNotifyChange}
                onOpenChange={setPublishDialogOpen}
                open={publishDialogOpen}
                publicationLabel={publicationLabel}
                showNotify={showNotify}
                title={title}
            />
            <div className={style({marginX: 'auto', display: 'flex', width: 'full', maxWidth: 1152, flexDirection: 'column', gap: 24, paddingY: 24})}>
            {errorMessage !== null && (
                <Alert variant="destructive">
                    <AlertDescription>{rbacErrorMessage(new Error(errorMessage), dict.common.rbac.messages)}</AlertDescription>
                </Alert>
            )}
            {readOnlyReason !== null ? (
                <Alert>
                    <AlertDescription>{readOnlyReason}</AlertDescription>
                </Alert>
            ) : null}
            {(isDraft || isScheduled) && blockedReason !== null ? (
                <Alert>
                    <AlertDescription>Vor dem Veröffentlichen: {blockedReason}</AlertDescription>
                </Alert>
            ) : null}
            <div className={style({display: 'grid', alignItems: 'start', gap: 24, gridTemplateColumns: {default: 'auto', lg: 'minmax(0,1fr) 20rem'}})}>
                <Card>
                    <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 16})}>
                        <SectionHeader
                            description={
                                kind === 'episode'
                                    ? 'Titel, URL und Shownotes — mit Vorschau und Medien aus der Mediathek.'
                                    : 'Titel, URL und Text — mit Vorschau und Medien aus der Mediathek.'
                            }
                            id="publication-content-heading"
                            title="Inhalt"
                        />
                        {isPublished ? (
                            <Alert>
                                <AlertDescription>
                                    {hasWorkingDraft
                                        ? `Live-${publicationLabel} bleibt online. Gespeicherte Änderungen liegen im Entwurf — „Änderungen veröffentlichen“ ersetzt die öffentliche Version.`
                                        : `Diese ${publicationLabel} ist veröffentlicht. Du kannst weiterbearbeiten; die Live-Seite bleibt online, bis du die Änderungen veröffentlichst.`}
                                </AlertDescription>
                            </Alert>
                        ) : null}
                        {status === 'SCHEDULED' || status === 'ARCHIVED' ? (
                            <Alert>
                                <AlertDescription>
                                    Diese {publicationLabel} ist {status === 'SCHEDULED' ? 'geplant' : 'archiviert'} — Felder sind gesperrt. Zum Bearbeiten {status === 'ARCHIVED' ? 'wiederherstellen' : 'die Planung aufheben'}.
                                </AlertDescription>
                            </Alert>
                        ) : null}
                        <label className={style({display: 'grid', gap: 8})}>
                            <span className={style({fontSize: 'body-sm', fontWeight: 'medium'})}>Titel</span>
                            <Input
                                aria-describedby="publication-title-hint"
                                className={style({fontSize: 'body-lg', fontWeight: 'bold'})}
                                value={title}
                                disabled={fieldsDisabled}
                                maxLength={255}
                                placeholder={dict.publication.titelEingeben}
                                onChange={(event) => onTitleChange(event.target.value)}
                            />
                            <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})} id="publication-title-hint">
                                Wird als Überschrift und im Feed angezeigt.
                            </span>
                        </label>
                        {onSlugChange !== undefined && slug !== undefined ? (
                            slugTaken !== undefined ? (
                                <SlugField
                                    checkTaken={slugTaken}
                                    disabled={fieldsDisabled}
                                    onChange={onSlugChange}
                                    value={slug}
                                />
                            ) : (
                                <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                                    <span>Slug</span>
                                    <Input
                                        value={slug}
                                        disabled={fieldsDisabled}
                                        onChange={(event) => onSlugChange(event.target.value)}
                                    />
                                </label>
                            )
                        ) : null}
                        {kind === 'article' ? (
                            <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                                <span>Auszug</span>
                                <Textarea
                                    rows={3}
                                    value={excerpt ?? ''}
                                    disabled={fieldsDisabled}
                                    placeholder={dict.publication.teaserKartenEMailBenachrichtigungen}
                                    onChange={(event) => onExcerptChange?.(event.target.value)}
                                />
                                <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                                    Teaser für Karten und E-Mail-Benachrichtigungen.
                                </span>
                            </label>
                        ) : null}
                        <div className={style({display: 'flex', gap: 4, borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', paddingBottom: 12})} role="tablist" aria-label="Inhalt oder Vorschau">
                            <button
                                aria-controls={writePanelId}
                                aria-selected={activeTab === 'write'}
                                className={tabStyle({isSelected: activeTab === 'write'}) + ' dw-focus-ring'}
                                id={writeTabId}
                                onClick={() => setActiveTab('write')}
                                onKeyDown={(event) => handleTabKeyDown(event, 'write')}
                                role="tab"
                                tabIndex={activeTab === 'write' ? 0 : -1}
                                type="button"
                            >
                                Schreiben
                            </button>
                            <button
                                aria-controls={previewPanelId}
                                aria-selected={activeTab === 'preview'}
                                className={tabStyle({isSelected: activeTab === 'preview'}) + ' dw-focus-ring'}
                                id={previewTabId}
                                onClick={() => setActiveTab('preview')}
                                onKeyDown={(event) => handleTabKeyDown(event, 'preview')}
                                role="tab"
                                tabIndex={activeTab === 'preview' ? 0 : -1}
                                type="button"
                            >
                                Vorschau
                            </button>
                        </div>
                        <div
                            aria-labelledby={writeTabId}
                            hidden={activeTab !== 'write'}
                            id={writePanelId}
                            role="tabpanel"
                            tabIndex={activeTab === 'write' ? 0 : -1}
                        >
                                <ShowNotesEditor
                                    helperText={
                                        kind === 'episode'
                                            ? 'Shownotes erscheinen im Feed und auf der Folgenseite. Über „Medium“ Bilder einbetten oder Audio/Video/Dokumente verlinken (nur öffentliche Dateien).'
                                            : 'Der Text erscheint auf der Beitragsseite und im Feed. Über „Medium“ Bilder einbetten oder Audio/Video/Dokumente verlinken (nur öffentliche Dateien).'
                                    }
                                    label={bodyLabel}
                                    value={body}
                                    onChange={onBodyChange}
                                    disabled={fieldsDisabled}
                                    onAuthRequired={onAuthRequired}
                                />
                        </div>
                        <div
                            aria-labelledby={previewTabId}
                            className={style({display: 'grid', gap: 16})}
                            hidden={activeTab !== 'preview'}
                            id={previewPanelId}
                            role="tabpanel"
                            tabIndex={activeTab === 'preview' ? 0 : -1}
                        >
                                <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                                    So sieht der Text ungefähr auf der öffentlichen Seite aus. Eingebettete Bilder stammen aus der Mediathek (öffentliche Dateien).
                                </p>
                                {previewLink !== null ? (
                                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                                        {previewUrlHint ?? 'Öffentliche URL:'}{' '}
                                        <a
                                            className={style({wordBreak: 'break-all', color: 'accent', textDecoration: 'underline'})}
                                            href={previewLink}
                                            rel="noreferrer"
                                            target="_blank"
                                        >
                                            {previewUrl}
                                        </a>
                                    </p>
                                ) : null}
                                <article className={style({display: 'grid', gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'neutral-subtle', padding: 20})}>
                                    {previewImageUrl !== null ? (
                                        <img
                                            alt={previewImageAlt}
                                            className={style({aspectRatio: 'video', width: 'full', borderRadius: 'lg', objectFit: 'cover'})}
                                            src={previewImageUrl}
                                        />
                                    ) : null}
                                    <h2 className={style({textWrap: 'pretty', fontSize: 'title-2xl', fontWeight: 'bold'})}>
                                        {title.trim().length > 0 ? title : 'Ohne Titel'}
                                    </h2>
                                    {kind === 'article' && (previewExcerpt ?? excerpt ?? '').trim().length > 0 ? (
                                        <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                                            {previewExcerpt ?? excerpt}
                                        </p>
                                    ) : null}
                                    {body.trim().length > 0 ? (
                                        <div
                                            className="content-prose"
                                            dangerouslySetInnerHTML={{__html: sanitizedBody}}
                                        />
                                    ) : (
                                        <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                                            Noch kein Text — über „Schreiben“ Inhalte und Medien hinzufügen.
                                        </p>
                                    )}
                                </article>
                        </div>
                        {kind === 'article' && onSeoDescriptionChange !== undefined ? (
                            <details className={style({display: 'grid', gap: 8, borderRadius: 'lg', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', padding: 12})}>
                                <summary className={style({cursor: 'pointer', fontSize: 'body-sm', fontWeight: 'medium'})}>
                                    SEO-Einstellungen
                                </summary>
                                <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                                    <span>SEO-Beschreibung</span>
                                    <Textarea
                                        maxLength={512}
                                        rows={3}
                                        value={seoDescription ?? ''}
                                        disabled={fieldsDisabled}
                                        onChange={(event) =>
                                            onSeoDescriptionChange(event.target.value)
                                        }
                                    />
                                    <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                                        Meta-Beschreibung für Suchmaschinen (max. 512 Zeichen).
                                    </span>
                                </label>
                            </details>
                        ) : null}
                    </CardContent>
                </Card>
                <div className={style({display: 'flex', minWidth: 0, flexDirection: 'column', gap: 16})}>
                    <Card>
                        <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 16})}>
                            <SectionHeader
                                as="h3"
                                description={dict.publication.werDarfLesenGiltSeiteFeed}
                                title="Zugriff"
                            />
                            <AccessPolicySelect
                                value={accessPolicy}
                                onChange={onAccessPolicyChange}
                                disabled={fieldsDisabled}
                            />
                            {onRequiredLevelChange !== undefined ? (
                                <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                                    <span>Mindest-Stufe</span>
                                    <LevelSelect
                                        disabled={fieldsDisabled || accessPolicy === 'FREE'}
                                        onChange={onRequiredLevelChange}
                                        value={requiredLevelSortOrder ?? null}
                                    />
                                    <span className={style({fontWeight: 'normal', color: 'neutral-subdued'})}>
                                        Niedrigste Stufe, die Zugriff erhält. Zugriff hat, wessen
                                        höchste Stufe ≥ Mindest-Stufe ist. „Öffentlich“ = jede aktive
                                        Stufe reicht.
                                        {accessPolicy === 'FREE'
                                            ? ' Nur relevant für kostenpflichtige Inhalte.'
                                            : ''}
                                    </span>
                                </label>
                            ) : null}
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 16})}>
                            <SectionHeader
                                as="h3"
                                description={dict.publication.planenZurueckdatierenBenachrichtigen}
                                title={dict.podcast.veroeffentlichung}
                            />
                            <fieldset className={style({margin: 0, display: 'flex', minWidth: 0, flexDirection: 'column', gap: 12, borderWidth: 0, padding: 0})} disabled={isSaving || readOnly}>
                                <legend className="sr-only">Veröffentlichung</legend>
                                {(isDraft || isScheduled) && (
                                    <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 8})}>
                                        <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                                            <span>Veröffentlicht am</span>
                                            <Input
                                                type="datetime-local"
                                                value={publishedAt}
                                                onChange={(event) => onPublishedAtChange(event.target.value)}
                                            />
                                            <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                                                Optional. Leer lassen für „jetzt“. Vergangenes Datum zum Backdaten.
                                            </span>
                                        </label>
                                    </div>
                                )}

                                {(isDraft || isScheduled) && (
                                    <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 8})}>
                                        <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})}>
                                            <span>Geplant für</span>
                                            <Input
                                                aria-describedby="publication-scheduled-hint"
                                                aria-invalid={scheduleValidationError !== null}
                                                type="datetime-local"
                                                value={scheduledAt}
                                                onChange={(event) => onScheduledAtChange(event.target.value)}
                                            />
                                            <span className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})} id="publication-scheduled-hint">
                                                Zeitpunkt in deiner lokalen Zeitzone. Erst mit „Planen“ wirksam.
                                            </span>
                                        </label>
                                        {isDraft && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={onSchedule}
                                                disabled={publishDisabled || scheduledAt.trim().length === 0}
                                            >
                                                Planen
                                            </Button>
                                        )}
                                        {isScheduled && (
                                            <Button type="button" variant="outline" onClick={onCancelSchedule}>
                                                {dict.common.cancelSchedule}
                                            </Button>
                                        )}
                                    </div>
                                )}

                                {showNotify && (isDraft || isScheduled) ? (
                                    <NotifySubscribersControls
                                        audienceHint={notifyAudienceHint}
                                        disabled={readOnly}
                                        mode="draft"
                                        notifySubscribers={notifySubscribers}
                                        onNotifyChange={onNotifyChange}
                                        preview={notifyPreview}
                                    />
                                ) : null}
                                {showNotify && isPublished ? (
                                    <NotifySubscribersControls
                                        audienceHint={notifyAudienceHint}
                                        disabled={readOnly || isSaving}
                                        isRetrying={isRetryingNotify}
                                        mode="published"
                                        notifySubscribers={false}
                                        onNotifyChange={onNotifyChange}
                                        onRetry={onRetryNotify}
                                        preview={notifyPreview}
                                    />
                                ) : null}
                                {publishValidationError !== null && (isDraft || isScheduled) ? (
                                    <p className={style({fontSize: 'ui-xs', color: 'negative'})} role="alert">
                                        {publishValidationError}
                                    </p>
                                ) : null}
                                {scheduleValidationError !== null && (isDraft || isScheduled) ? (
                                    <p className={style({fontSize: 'ui-xs', color: 'negative'})} role="alert">
                                        {scheduleValidationError}
                                    </p>
                                ) : null}
                                {blockedReason !== null && (isDraft || isScheduled) ? (
                                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} role="status">
                                        Vor dem Veröffentlichen: {blockedReason}
                                    </p>
                                ) : null}
                            </fieldset>
                        </CardContent>
                    </Card>
                    {sidebarExtra}
                </div>
            </div>
            </div>
        </PageStack>
    )
}
