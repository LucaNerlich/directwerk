'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import SelectControl from '@/components/studio/SelectControl'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import {Textarea} from '@directwerk/ui/components/textarea'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import {Skeleton} from '@directwerk/ui/components/skeleton'

import Form from 'next/form'
import {useRouter} from 'next/navigation'
import {useActionState, useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react'

import {getContentEmailTemplate, upsertContentEmailTemplate} from '@/lib/api/tenantSettingsApi'
import type {ContentEmailTemplate, ContentEmailTemplateType} from '@directwerk/api/types'

import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import type {Dictionary} from '@/lib/i18n/dictionary'

interface TemplateFormState {
    error: string | null
    success: string | null
}

const INITIAL_STATE: TemplateFormState = {error: null, success: null}

const CONTENT_TYPES: ContentEmailTemplateType[] = ['EPISODE', 'ARTICLE']

export default function EmailTemplatesClient({notice}: {notice?: ReactNode}): React.JSX.Element {
    const dict = useDictionary()
    const router = useRouter()
    const authRedirect = useAuthRequired()
    const [contentType, setContentType] = useState<ContentEmailTemplateType>('EPISODE')
    const contentTypeRef = useRef(contentType)
    useLayoutEffect(() => {
        contentTypeRef.current = contentType
    }, [contentType])
    const [template, setTemplate] = useState<ContentEmailTemplate | null>(null)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)

    useEffect(() => {
        let active = true
        setIsLoading(true)
        setLoadError(null)

        getContentEmailTemplate( contentType)
            .then((result) => {
                if (!active) {
                    return
                }
                setTemplate(result)
                setIsLoading(false)
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (authRedirect(error)) return
                setLoadError(
                    error instanceof Error
                        ? error.message
                        : dict.settings.eMailVorlageKonnteGeladen,
                )
                setIsLoading(false)
            })

        return () => {
            active = false
        }
    }, [contentType, router])

    return (
        <PageStack>
            <PageHeader
                eyebrow={dict.nav.verwaltung.settings}
                title={dict.nav.verwaltung.emailTemplates}
                description={dict.settings.vorlagenBenachrichtigungenNeuenFolgenBeitrae}
            />
            {notice}

            <div className={style({display: 'grid', width: 'full', maxWidth: 576, gap: 8})}>
                <Label htmlFor="contentType">{dict.settings.inhaltstyp}</Label>
                <SelectControl
                    id="contentType"
                    onChange={(event) =>
                        setContentType(event.target.value as ContentEmailTemplateType)
                    }
                    value={contentType}
                >
                    {CONTENT_TYPES.map((type) => (
                        <option key={type} value={type}>
                            {type === 'EPISODE'
                                ? dict.settings.contentTypeEpisode
                                : dict.settings.contentTypeArticle}
                        </option>
                    ))}
                </SelectControl>
                <p className={style({font: 'ui-xs', color: 'neutral-subdued'})}>
                    {contentType === 'EPISODE'
                        ? dict.settings.abonnentenVersendetSobaldNeueFolgeErscheint
                        : dict.settings.abonnentenVersendetSobaldNeuerBeitragErsche}
                </p>
            </div>

            {isLoading ? (
                <div className={style({display: 'grid', gap: 12})} aria-busy="true">
                    <p className={style({font: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loading}</p>
                    <Skeleton className={style({height: 40, width: 'full', maxWidth: 576})} />
                    <Skeleton className={style({height: 192, width: 'full', maxWidth: 576})} />
                </div>
            ) : null}
            {loadError !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{loadError}</AlertDescription>
                </Alert>
            ) : null}

            {!isLoading && loadError === null ? (
                <Card className={style({maxWidth: 576})}>
                    <CardHeader>
                        <CardTitle>{contentType === 'EPISODE' ? dict.settings.vorlageNeueFolge : dict.settings.vorlageNeuerBeitrag}</CardTitle>
                        <CardDescription>{dict.settings.betreffHtmlInhaltBenachrichtigungsMail}</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <TemplateForm
                            key={contentType}
                            authRedirect={authRedirect}
                            contentType={contentType}
                            dict={dict}
                            onSaved={(updated) => {
                                if (updated.contentType === contentTypeRef.current) {
                                    setTemplate(updated)
                                }
                            }}
                            template={template}
                        />
                    </CardContent>
                </Card>
            ) : null}
        </PageStack>
    )
}

interface TemplateFormProps {
    authRedirect: (error: unknown) => boolean
    contentType: ContentEmailTemplateType
    dict: Dictionary
    onSaved: (template: ContentEmailTemplate) => void
    template: ContentEmailTemplate | null
}

function TemplateForm({
    authRedirect,
    contentType,
    dict,
    onSaved,
    template,
}: TemplateFormProps): React.JSX.Element {
    async function saveAction(
        _previous: TemplateFormState,
        formData: FormData,
    ): Promise<TemplateFormState> {
        const subjectTemplate = String(formData.get('subjectTemplate') ?? '').trim()
        const bodyHtml = String(formData.get('bodyHtml') ?? '').trim()
        if (subjectTemplate.length === 0 || bodyHtml.length === 0) {
            return {
                error: dict.settings.betreffInhaltErforderlich,
                success: null,
            }
        }

        try {
            const updated = await upsertContentEmailTemplate(
                contentType,
                {subjectTemplate, bodyHtml},
            )
            onSaved(updated)
            return {error: null, success: dict.settings.vorlageGespeichert}
        } catch (error: unknown) {
            if (authRedirect(error)) return INITIAL_STATE
            return {
                error:
                    error instanceof Error
                        ? error.message
                        : dict.settings.vorlageKonnteGespeichert,
                success: null,
            }
        }
    }

    const [state, formAction, pending] = useActionState(saveAction, INITIAL_STATE)
    const s = dict.settings

    return (
        <Form action={formAction} className={style({display: 'grid', width: 'full', gap: 20})}>
            {/* Uncontrolled inputs need remounting when the template updates in place. */}
            <div className={style({display: 'grid', gap: 8})}>
                <Label htmlFor="subjectTemplate">{s.betreffLabel}</Label>
                <Input
                    key={template?.subjectTemplate ?? ''}
                    aria-describedby="subjectTemplate-help"
                    defaultValue={template?.subjectTemplate ?? ''}
                    id="subjectTemplate"
                    maxLength={512}
                    name="subjectTemplate"
                    placeholder={contentType === 'EPISODE' ? s.neueFolgeTitle : s.neuerBeitragTitle}
                    required
                    type="text"
                />
                <p className={style({font: 'ui-xs', color: 'neutral-subdued'})} id="subjectTemplate-help">
                    {s.platzhalterTitleHinweis}
                </p>
            </div>
            <div className={style({display: 'grid', gap: 8})}>
                <Label htmlFor="bodyHtml">{s.htmlInhaltLabel}</Label>
                <Textarea
                    key={template?.bodyHtml ?? ''}
                    aria-describedby="bodyHtml-help"
                    defaultValue={template?.bodyHtml ?? ''}
                    id="bodyHtml"
                    name="bodyHtml"
                    required
                    rows={12}
                />
                <p className={style({font: 'ui-xs', color: 'neutral-subdued'})} id="bodyHtml-help">
                    {contentType === 'EPISODE' ? (
                        <>
                            {s.htmlPlatzhalterHinweis}{' '}
                            {'{{title}}'}, {'{{excerpt}}'}, {'{{contentUrl}}'},{' '}
                            {'{{preferencesUrl}}'}, {'{{recipientName}}'}, {'{{siteTitle}}'},{' '}
                            {'{{tenantName}}'}, {'{{primaryColor}}'}.
                        </>
                    ) : (
                        <>
                            {s.htmlPlatzhalterHinweis}{' '}
                            {'{{title}}'}, {'{{excerpt}}'}, {'{{contentUrl}}'},{' '}
                            {'{{unsubscribeUrl}}'}, {'{{recipientName}}'}, {'{{siteTitle}}'},{' '}
                            {'{{tenantName}}'}, {'{{primaryColor}}'}.
                        </>
                    )}
                </p>
            </div>
            {state.error ? (
                <Alert variant="destructive">
                    <AlertDescription>{state.error}</AlertDescription>
                </Alert>
            ) : null}
            {state.success ? (
                <Alert role="status">
                    <AlertDescription>{state.success}</AlertDescription>
                </Alert>
            ) : null}
            <div>
                <Button disabled={pending} type="submit">
                    {pending ? dict.common.saving : dict.common.save}
                </Button>
            </div>
        </Form>
    )
}
