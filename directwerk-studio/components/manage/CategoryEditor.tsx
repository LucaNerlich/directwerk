'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import SelectControl from '@/components/studio/SelectControl'
import TenantAdminGuard from '@/components/studio/TenantAdminGuard'
import {suggestSlug} from '@/lib/api/studioHelpers'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import {Checkbox} from '@directwerk/ui/components/checkbox'
import ConfirmDialog from '@directwerk/ui/components/confirm-dialog'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import {Skeleton} from '@directwerk/ui/components/skeleton'

import LocaleLink from '@/components/i18n/LocaleLink'

import {HTML_SLUG_PATTERN} from '@directwerk/api/constants'
import {t} from '@/lib/i18n/dictionary'
import {
    createCategory,
    deactivateCategory,
    listCategories,
    updateCategory,
} from '@/lib/api/catalogApi'
import type {
    CategorySummary,
    CreateCategoryInput,
    UpdateCategoryInput,
} from '@directwerk/api/types'
import {useResourceEditor} from '@/lib/hooks/useResourceEditor'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useState} from 'react'

interface CategoryEditorProps {
    categoryId?: number
}

interface CategoryFormValues {
    name: string
    slug: string
    parentId: string
    active: boolean
}

const INITIAL_VALUES: CategoryFormValues = {name: '', slug: '', parentId: '', active: true}

function toCategoryValues(category: CategorySummary): CategoryFormValues {
    return {
        name: category.name,
        slug: category.slug,
        parentId: category.parentId === null ? '' : String(category.parentId),
        active: category.active,
    }
}

function parseOptionalId(value: string): number | undefined {
    const text = value.trim()
    if (text.length === 0) {
        return undefined
    }
    const parsed = Number.parseInt(text, 10)
    return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : undefined
}

export default function CategoryEditor({categoryId}: CategoryEditorProps): React.JSX.Element {
    return (
        <TenantAdminGuard>
            <CategoryEditorForm categoryId={categoryId} />
        </TenantAdminGuard>
    )
}

function CategoryEditorForm({categoryId}: CategoryEditorProps): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.manage
    const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false)
    const {
        entity: category,
        entities: categories,
        values,
        setField,
        isNew,
        isLoading,
        loadError,
        isSaving,
        isDeactivating,
        errorMessage,
        statusMessage,
        handleSubmit,
        handleDeactivate,
    } = useResourceEditor<
        CategorySummary,
        CategoryFormValues,
        CreateCategoryInput,
        UpdateCategoryInput
    >({
        id: categoryId,
        load: listCategories,
        alwaysLoad: true,
        create: createCategory,
        update: updateCategory,
        deactivate: deactivateCategory,
        initialValues: INITIAL_VALUES,
        toValues: toCategoryValues,
        validate: (current) =>
            current.name.trim().length === 0 ? m.nameErforderlich : null,
        buildCreate: (current) => ({
            slug: current.slug.trim() || suggestSlug(current.name) || 'kategorie',
            name: current.name.trim(),
            parentId: parseOptionalId(current.parentId),
        }),
        buildUpdate: (current) => ({
            name: current.name.trim(),
            parentId: parseOptionalId(current.parentId),
            active: current.active,
            // #530: an omitted parentId means "leave unchanged", so picking "Keine" must
            // ask the API to lift the parent explicitly.
            clearParentId: current.parentId === '',
        }),
        redirectPath: (created) => `/manage/categories/${created.id}`,
        createSuccessMessage: (created) => t(m.kategorieAngelegt, {'created.name': created.name}),
        updateSuccessMessage: m.kategorieGespeichert,
        messages: {
            notFound: m.kategorieGefunden,
            loadFailed: m.kategorieKonnteGeladen,
            saveFailed: dict.common.actionFailed,
            deactivateFailed: m.deaktivierungFehlgeschlagen,
        },
    })

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader
                    eyebrow={dict.nav.verwaltung.organisation}
                    title={isNew ? m.neueKategorie : m.kategorieBearbeiten}
                    description={dict.manage.themenTagsFolgenBeitraegeGetrenntPodcast}
                />
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loadingShort}</p>
                <Skeleton className={style({height: 256, width: 'full', maxWidth: 576})} />
            </PageStack>
        )
    }

    if (loadError) {
        return (
            <PageStack>
                <Alert variant="destructive">
                    <AlertDescription>
                        {loadError}{' '}
                        <LocaleLink className={style({textDecoration: 'underline'})} href="/manage/categories">
                            {dict.common.backToList}
                        </LocaleLink>
                    </AlertDescription>
                </Alert>
            </PageStack>
        )
    }

    const parentOptions = categories.filter(
        (item) => item.active && item.id !== categoryId && item.parentId === null,
    )

    return (
        <PageStack>
            <PageHeader
                eyebrow={dict.nav.verwaltung.organisation}
                title={isNew ? m.neueKategorie : m.kategorieBearbeiten}
                description={dict.manage.themenTagsFolgenBeitraegeGetrenntPodcast}
                actions={
                    <LocaleButtonLink variant="outline" href={"/manage/categories"}>
                        {dict.common.backToList}
                    </LocaleButtonLink>
                }
            />

            {errorMessage ? (
                <Alert variant="destructive">
                    <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
            ) : null}
            {statusMessage ? (
                <Alert role="status">
                    <AlertDescription>{statusMessage}</AlertDescription>
                </Alert>
            ) : null}

            <Card className={style({maxWidth: 576})}>
                <CardHeader>
                    <CardTitle>{dict.media.details}</CardTitle>
                    <CardDescription>{m.nameKennungOptionaleOberkategorie}</CardDescription>
                </CardHeader>
                <CardContent>
            <form className={style({display: 'grid', gap: 20})} onSubmit={(event) => void handleSubmit(event)}>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="category-name">{dict.common.name}</Label>
                    <Input
                        aria-describedby="category-name-help"
                        id="category-name"
                        maxLength={255}
                        onChange={(event) => setField('name', event.target.value)}
                        placeholder={m.kategorieNamePlatzhalter}
                        required
                        type="text"
                        value={values.name}
                    />
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="category-name-help">
                        {m.anzeigenameListenFiltern}
                    </p>
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="category-slug">Slug</Label>
                    <Input
                        aria-describedby="category-slug-help"
                        disabled={!isNew}
                        id="category-slug"
                        maxLength={64}
                        onChange={(event) => setField('slug', event.target.value)}
                        pattern={HTML_SLUG_PATTERN}
                        placeholder={m.kategorieSlugPlatzhalter}
                        type="text"
                        value={values.slug}
                    />
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="category-slug-help">
                        {m.kennungHinweis}{' '}
                        {isNew ? m.namenVorgeschlagenWennLeerLaesst : m.anlegenMehrAenderbar}
                    </p>
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="category-parent">{m.uebergeordneteKategorie}</Label>
                    <SelectControl
                        aria-describedby="category-parent-help"
                        id="category-parent"
                        onChange={(event) => setField('parentId', event.target.value)}
                        value={values.parentId}
                    >
                        <option value="">{m.keineObersteKategorie}</option>
                        {parentOptions.map((item) => (
                            <option key={item.id} value={item.id}>
                                {item.name}
                            </option>
                        ))}
                    </SelectControl>
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="category-parent-help">
                        {m.kategorieElternHinweis}
                    </p>
                </div>
                {!isNew ? (
                    <Checkbox
                        checked={values.active}
                        className={style({fontWeight: 'normal'})}
                        id="category-active"
                        onCheckedChange={(checked) => setField('active', checked === true)}
                    >
                        <span>{dict.common.active} <span className={style({color: 'neutral-subdued'})}>{m.inaktiveKategorienAusgeblendet}</span></span>
                    </Checkbox>
                ) : null}
                <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                    <Button disabled={isSaving} type="submit">
                        {isSaving ? dict.common.saving : dict.common.save}
                    </Button>
                    {!isNew && category?.active ? (
                        <>
                            <Button
                                disabled={isDeactivating}
                                onClick={() => setConfirmDeactivateOpen(true)}
                                type="button"
                                variant="outline"
                            >
                                {isDeactivating ? m.deaktiviert : m.deaktivieren}
                            </Button>
                        </>
                    ) : null}
                </div>
            </form>
                </CardContent>
            </Card>
            <ConfirmDialog
                cancelLabel={dict.common.cancel}
                confirmLabel={m.kategorieDeaktivieren}
                description={m.kategorieDeaktivierenBeschreibung}
                destructive
                onConfirm={() => {
                    void handleDeactivate().finally(() => setConfirmDeactivateOpen(false))
                }}
                onOpenChange={(open) => {
                    if (!open && isDeactivating) return
                    setConfirmDeactivateOpen(open)
                }}
                open={confirmDeactivateOpen}
                pending={isDeactivating}
                pendingLabel={m.deaktiviert}
                title={m.kategorieDeaktivierenTitel}
            />
        </PageStack>
    )
}
