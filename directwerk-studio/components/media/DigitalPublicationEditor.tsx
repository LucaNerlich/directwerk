'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {HTML_SLUG_PATTERN} from '@directwerk/api/constants'
import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import ConfirmDialog from '@directwerk/ui/components/confirm-dialog'
import EmptyState from '@directwerk/ui/components/empty-state'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {Textarea} from '@directwerk/ui/components/textarea'
import {useRouter} from 'next/navigation'

import {useLocalizedPath} from '@/components/i18n/useLocalizedPath'
import {useEffect, useState} from 'react'

import MediaLibraryPicker from '@/components/media/MediaLibraryPicker'
import PublicationStatusBadge from '@/components/publication/PublicationStatusBadge'
import LevelSelect from '@/components/studio/LevelSelect'
import SelectControl from '@/components/studio/SelectControl'
import {
    archiveDigitalPublication,
    createDigitalPublication,
    deleteDigitalPublication,
    getDigitalPublication,
    publishDigitalPublication,
    unarchiveDigitalPublication,
    unpublishDigitalPublication,
    updateDigitalPublication,
} from '@/lib/api/digitalPublicationsApi'
import {hasModule} from '@/lib/api/client'
import {suggestSlug} from '@/lib/api/studioHelpers'
import {useDeskAccess} from '@/lib/rbac/useDeskAccess'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'
import type {
    AccessPolicy,
    CreateDigitalPublicationInput,
    DigitalPublication,
    PublicationAction,
    UpdateDigitalPublicationInput,
} from '@directwerk/api/types'

import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'

interface DigitalPublicationEditorProps {
    publicationId?: number
}

export default function DigitalPublicationEditor({
    publicationId,
}: DigitalPublicationEditorProps): React.JSX.Element {
    const dict = useDictionary()
    const b = dict.bonus
    const router = useRouter()
    const localize = useLocalizedPath()
    const authRedirect = useAuthRequired()
    const config = useSiteConfig()
    const hasBonusContent = hasModule(config, 'BONUS_CONTENT')
    const isNew = publicationId === undefined
    const [publication, setPublication] = useState<DigitalPublication | null>(null)
    const [title, setTitle] = useState('')
    const [slug, setSlug] = useState('')
    const [description, setDescription] = useState('')
    const [assetId, setAssetId] = useState<number | null>(null)
    const [accessPolicy, setAccessPolicy] = useState<AccessPolicy>('FREE')
    const [requiredLevelSortOrder, setRequiredLevelSortOrder] = useState<number | null>(null)
    const [isLoading, setIsLoading] = useState(!isNew)
    const [isSaving, setIsSaving] = useState(false)
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)
    // RBAC desk adaptation (issue #148): bonus files reference the media
    // library, so editing adapts to the MEDIA_ASSET rights. Hook call stays
    // above all early returns; new rows count as own.
    const desk = useDeskAccess({
        entity: 'MEDIA_ASSET',
        ownerUserId: publicationId === undefined ? undefined : (publication?.createdBy ?? null),
        kind: 'Bonusdatei',
    })

    useEffect(() => {
        if (!hasBonusContent || isNew || publicationId === undefined) {
            return
        }
        let active = true
        setIsLoading(true)
        getDigitalPublication( publicationId)
            .then((loaded) => {
                if (!active) {
                    return
                }
                setPublication(loaded)
                setTitle(loaded.title)
                setSlug(loaded.slug)
                setDescription(loaded.description ?? '')
                setAssetId(loaded.assetId)
                setAccessPolicy(loaded.accessPolicy)
                setRequiredLevelSortOrder(loaded.requiredLevelSortOrder)
                setIsLoading(false)
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (authRedirect(error)) return
                setErrorMessage(
                    error instanceof Error ? error.message : b.bonusdateiKonnteGeladen,
                )
                setIsLoading(false)
            })
        return () => {
            active = false
        }
    }, [authRedirect, hasBonusContent, isNew, publicationId])

    const canModify = isNew ? desk.canCreate : desk.canEdit
    const modifyBlockedReason = isNew ? desk.createBlockedReason : desk.editBlockedReason
    // New items behave as an unsaved draft; loaded items carry the server's transition table.
    const availableActions: PublicationAction[] = publication?.availableActions
        ?? (isNew ? ['EDIT', 'PUBLISH', 'DELETE'] : [])
    const can = (action: PublicationAction): boolean => availableActions.includes(action)
    const readOnly = !can('EDIT') || !canModify

    async function runAction(action: () => Promise<DigitalPublication>, success: string): Promise<void> {
        setIsSaving(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            const saved = await action()
            setPublication(saved)
            setTitle(saved.title)
            setSlug(saved.slug)
            setDescription(saved.description ?? '')
            setAssetId(saved.assetId)
            setAccessPolicy(saved.accessPolicy)
            setRequiredLevelSortOrder(saved.requiredLevelSortOrder)
            setStatusMessage(success)
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(error instanceof Error ? error.message : dict.common.actionFailed)
        } finally {
            setIsSaving(false)
        }
    }

    async function handleSave(): Promise<void> {
        if (assetId === null) {
            setErrorMessage(b.dokumentMediathekWaehlen)
            return
        }
        const createInput: CreateDigitalPublicationInput = {
            slug: slug.trim(),
            title: title.trim(),
            description: description.trim() || undefined,
            assetId,
            accessPolicy,
            requiredLevelSortOrder:
                accessPolicy === 'PAID' ? (requiredLevelSortOrder ?? 0) : undefined,
        }
        if (isNew) {
            setIsSaving(true)
            setErrorMessage(null)
            try {
                const created = await createDigitalPublication( createInput)
                router.replace(localize(`/bonus/${created.id}`))
            } catch (error: unknown) {
                if (authRedirect(error)) return
                setErrorMessage(
                    error instanceof Error ? error.message : b.bonusdateiKonnteAngelegt,
                )
                setIsSaving(false)
            }
            return
        }
        if (publicationId === undefined) {
            return
        }
        const updateInput: UpdateDigitalPublicationInput = {
            slug: slug.trim(),
            title: title.trim(),
            description: description.trim(),
            assetId,
            accessPolicy,
            requiredLevelSortOrder:
                accessPolicy === 'PAID' ? (requiredLevelSortOrder ?? 0) : undefined,
        }
        await runAction(
            () => updateDigitalPublication( publicationId, updateInput),
            b.gespeichert,
        )
    }

    if (!hasBonusContent) {
        return (
            <PageStack>
                <PageHeader
                    eyebrow={b.mediaEyebrow}
                    title={b.bonusdateiTitle}
                    description={b.dokumentMediathekTitelZugangVeroeffentlichun}
                />
                <div role="status">
                    <EmptyState
                        title={b.bonusdateienVerfuegbar}
                        description={
                            <>
                                {b.modulInaktivPrefix} <code>BONUS_CONTENT</code>{' '}
                                {b.modulInaktivSuffix}
                            </>
                        }
                    />
                </div>
            </PageStack>
        )
    }

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader eyebrow={b.mediaEyebrow} title={b.bonusdateiTitle} description={b.geladen} />
                <Skeleton className={style({height: 160, width: 'full'})} />
            </PageStack>
        )
    }

    return (
        <PageStack>
            <PageHeader
                eyebrow={b.mediaEyebrow}
                title={isNew ? b.neueBonusdatei : title || b.bonusdateiTitle}
                description={b.dokumentMediathekTitelZugangVeroeffentlichun}
                actions={
                    publication !== null ? (
                        <PublicationStatusBadge
                            status={
                                publication.status === 'DRAFT'
                                    ? 'DRAFT'
                                    : publication.status === 'PUBLISHED'
                                      ? 'PUBLISHED'
                                      : 'ARCHIVED'
                            }
                        />
                    ) : undefined
                }
            />
            {errorMessage !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
            ) : null}
            {statusMessage !== null ? (
                <Alert role="status">
                    <AlertDescription>{statusMessage}</AlertDescription>
                </Alert>
            ) : null}
            {!canModify && modifyBlockedReason !== null ? (
                <Alert>
                    <AlertDescription>{modifyBlockedReason}</AlertDescription>
                </Alert>
            ) : null}

            <section className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                <SectionHeader title={b.inhaltHeading} description={b.titelDokument} />
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="bonus-title">{dict.common.title}</Label>
                    <Input
                        disabled={isSaving || readOnly}
                        id="bonus-title"
                        onChange={(event) => {
                            const next = event.target.value
                            setTitle(next)
                            // Only fill an untouched slug; the other editors do the same, so a
                            // hand-typed public link survives later title edits (#752).
                            if (slug.trim().length === 0) {
                                setSlug(suggestSlug(next))
                            }
                        }}
                        value={title}
                    />
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="bonus-slug">Slug</Label>
                    <Input
                        disabled={isSaving || readOnly}
                        id="bonus-slug"
                        pattern={HTML_SLUG_PATTERN}
                        value={slug}
                        onChange={(event) => setSlug(event.target.value)}
                    />
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="bonus-description">{b.beschreibungLabel}</Label>
                    <Textarea
                        disabled={isSaving || readOnly}
                        id="bonus-description"
                        rows={4}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                    />
                </div>
                <MediaLibraryPicker
                    assetType="DOCUMENT"
                    disabled={isSaving || readOnly}
                    label={dict.common.documentFromLibrary}
                    onAuthRequired={() => router.replace(localize('/login'))}
                    onSelect={(asset) => setAssetId(asset.id)}
                    selectedId={assetId}
                />
            </section>

            <section className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                <SectionHeader title={b.zugangHeading} description={b.freiAlleMitgliederBezahlt} />
                <label className={style({display: 'grid', gap: 4, fontSize: 'body-sm'})}>
                    <span>{b.zugangsrichtlinieLabel}</span>
                    <SelectControl
                        disabled={isSaving || readOnly}
                        id="bonus-access"
                        onChange={(event) => setAccessPolicy(event.target.value as AccessPolicy)}
                        value={accessPolicy}
                    >
                        <option value="FREE">{dict.common.access.free}</option>
                        <option value="PAID">{dict.common.access.paid}</option>
                    </SelectControl>
                </label>
                {accessPolicy === 'PAID' ? (
                    <LevelSelect
                        disabled={isSaving || readOnly}
                        onChange={setRequiredLevelSortOrder}
                        value={requiredLevelSortOrder}
                    />
                ) : null}
            </section>

            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                <Button disabled={isSaving || readOnly} onClick={() => void handleSave()} type="button">
                    {isNew ? dict.common.create : dict.common.save}
                </Button>
                {!isNew && publication !== null && can('PUBLISH') ? (
                    <Button
                        disabled={isSaving || readOnly || !desk.canPublish}
                        onClick={() =>
                            void runAction(
                                () => publishDigitalPublication( publication.id),
                                b.veroeffentlicht,
                            )
                        }
                        type="button"
                        variant="outline"
                    >
                        {dict.common.publish}
                    </Button>
                ) : null}
                {!isNew && publication !== null && can('UNPUBLISH') ? (
                    <Button
                        disabled={isSaving || !desk.canEdit}
                        onClick={() =>
                            void runAction(
                                () => unpublishDigitalPublication( publication.id),
                                b.zurueckgezogen,
                            )
                        }
                        type="button"
                        variant="outline"
                    >
                        {dict.common.unpublish}
                    </Button>
                ) : null}
                {!isNew && publication !== null && can('ARCHIVE') ? (
                    <Button
                        disabled={isSaving || !desk.canEdit}
                        onClick={() =>
                            void runAction(
                                () => archiveDigitalPublication( publication.id),
                                b.archiviert,
                            )
                        }
                        type="button"
                        variant="outline"
                    >
                        {dict.common.archive}
                    </Button>
                ) : null}
                {!isNew && publication !== null && can('UNARCHIVE') ? (
                    <Button
                        disabled={isSaving || !desk.canEdit}
                        onClick={() =>
                            void runAction(
                                () => unarchiveDigitalPublication( publication.id),
                                b.wiederhergestellt,
                            )
                        }
                        type="button"
                        variant="outline"
                    >
                        {dict.common.restore}
                    </Button>
                ) : null}
                {!isNew &&
                publication !== null &&
                can('DELETE') &&
                desk.canDelete ? (
                    <Button
                        disabled={isSaving}
                        onClick={() => setConfirmDeleteOpen(true)}
                        type="button"
                        variant="destructive"
                    >
                        {dict.common.delete}
                    </Button>
                ) : null}
                <LocaleButtonLink type="button" variant="ghost" href={"/bonus"}>
                    {dict.common.backToList}
                </LocaleButtonLink>
            </div>
            <ConfirmDialog
                cancelLabel={dict.common.cancel}
                closeLabel={dict.common.close}
                confirmLabel={dict.common.delete}
                description={t(b.loeschenBeschreibung, {name: publication?.title ?? title})}
                destructive
                onConfirm={() => {
                    if (publication === null) {
                        return
                    }
                    setConfirmDeleteOpen(false)
                    void (async () => {
                        setIsSaving(true)
                        try {
                            await deleteDigitalPublication( publication.id)
                            router.replace(localize('/bonus'))
                        } catch (error: unknown) {
                            if (authRedirect(error)) return
                            setErrorMessage(
                                error instanceof Error
                                    ? error.message
                                    : dict.media.loeschenFehlgeschlagen,
                            )
                            setIsSaving(false)
                        }
                    })()
                }}
                onOpenChange={setConfirmDeleteOpen}
                open={confirmDeleteOpen}
                pending={isSaving}
                title={b.bonusdateiLoeschenTitel}
            />
        </PageStack>
    )
}
