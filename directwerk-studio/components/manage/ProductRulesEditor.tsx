'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import SelectControl from '@/components/studio/SelectControl'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import {Label} from '@directwerk/ui/components/label'

import {useCallback, useEffect, useState} from 'react'
import {useRouter} from 'next/navigation'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'

import {listCategories, listFormats} from '@/lib/api/catalogApi'
import {listAllMedia} from '@/lib/api/listAllMedia'
import {listSeries} from '@/lib/api/podcastApi'
import {listProductRules, replaceProductRules} from '@/lib/api/subscriptionApi'
import {productScopeLabel} from '@/lib/subscription/displayLabels'
import type {
    CategorySummary,
    FormatSummary,
    MediaAsset,
    ProductAccessRuleInput,
    ProductAccessScopeType,
    SeriesSummary,
} from '@directwerk/api/types'
import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'

interface ProductRulesEditorProps {
    productId: number
}

interface DraftRule {
    scopeType: ProductAccessScopeType
    scopeId: string
}

const RULE_SCOPES: ProductAccessScopeType[] = [
    'ALL_PODCASTS',
    'PODCAST_SERIES',
    'FORMAT',
    'CATEGORY',
    'DIGITAL_ASSET',
]

export default function ProductRulesEditor({
    productId,
}: ProductRulesEditorProps): React.JSX.Element {
    const router = useRouter()
    const authRedirect = useAuthRequired()
    const dict = useDictionary()
    const m = dict.manage
    const labels = dict.common.labels
    const [drafts, setDrafts] = useState<DraftRule[]>([])
    const [series, setSeries] = useState<SeriesSummary[]>([])
    const [formats, setFormats] = useState<FormatSummary[]>([])
    const [categories, setCategories] = useState<CategorySummary[]>([])
    const [documents, setDocuments] = useState<MediaAsset[]>([])
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [loaded, setLoaded] = useState(false)
    const [loadAttempt, setLoadAttempt] = useState(0)

    const handleAuthError = useCallback(
        (error: unknown) => {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : dict.common.actionFailed,
            )
        },
        [router],
    )

    useEffect(() => {
        let active = true
        setLoaded(false)
        setDrafts([])
        setErrorMessage(null)

        Promise.all([
            listProductRules( productId),
            listSeries(),
            listFormats(),
            listCategories(),
            listAllMedia({assetType: 'DOCUMENT', status: 'READY'}),
        ])
            .then(([rules, seriesList, formatList, categoryList, mediaList]) => {
                if (!active) {
                    return
                }
                setDrafts(
                    rules.map((rule) => ({
                        scopeType: rule.scopeType,
                        scopeId: rule.scopeId === null ? '' : String(rule.scopeId),
                    })),
                )
                setSeries(seriesList)
                setFormats(formatList.filter((item) => item.active))
                setCategories(categoryList.filter((item) => item.active))
                setDocuments(mediaList)
                setLoaded(true)
                setIsLoading(false)
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                handleAuthError(error)
                setIsLoading(false)
            })

        return () => {
            active = false
        }
    }, [handleAuthError, loadAttempt, productId])

    function updateDraft(index: number, patch: Partial<DraftRule>): void {
        setDrafts((current) =>
            current.map((draft, draftIndex) =>
                draftIndex === index ? {...draft, ...patch} : draft,
            ),
        )
    }

    async function handleSave(): Promise<void> {
        setIsSaving(true)
        setErrorMessage(null)
        setStatusMessage(null)

        const rules: ProductAccessRuleInput[] = []
        for (const draft of drafts) {
            if (draft.scopeType === 'ALL_PODCASTS') {
                rules.push({scopeType: 'ALL_PODCASTS', scopeId: null})
                continue
            }

            const scopeId = Number.parseInt(draft.scopeId, 10)
            if (!Number.isSafeInteger(scopeId) || scopeId < 1) {
                setErrorMessage(
                    t(m.regelBrauchtZielWaehlen, {
                        scope: productScopeLabel(draft.scopeType, labels),
                    }),
                )
                setIsSaving(false)
                return
            }
            rules.push({scopeType: draft.scopeType, scopeId})
        }

        try {
            const saved = await replaceProductRules(
                productId,
                rules,
            )
            setDrafts(
                saved.map((rule) => ({
                    scopeType: rule.scopeType,
                    scopeId: rule.scopeId === null ? '' : String(rule.scopeId),
                })),
            )
            setStatusMessage(m.regelnGespeichert)
        } catch (error) {
            handleAuthError(error)
        } finally {
            setIsSaving(false)
        }
    }

    if (isLoading) {
        return (
            <Card aria-busy="true">
                <CardHeader>
                    <CardTitle>{m.zugriffsregelnPackage}</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{m.regelnLaden}</p>
                </CardContent>
            </Card>
        )
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle id="product-rules-heading">{m.zugriffsregelnPackage}</CardTitle>
                <CardDescription>{m.regelnBeschreibung}</CardDescription>
            </CardHeader>
            <CardContent className={style({display: 'grid', gap: 16})}>
            {drafts.length === 0 && loaded ? (
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                    {m.keineRegeln}
                </p>
            ) : null}
            {errorMessage ? (
                <Alert variant="destructive">
                    <AlertDescription>
                        {errorMessage}
                        {!loaded ? (
                            <Button
                                className={style({marginStart: 12})}
                                onClick={() => setLoadAttempt((current) => current + 1)}
                                size="sm"
                                type="button"
                                variant="outline"
                            >
                                {dict.common.retry}
                            </Button>
                        ) : null}
                    </AlertDescription>
                </Alert>
            ) : null}
            {statusMessage ? (
                <Alert role="status">
                    <AlertDescription>{statusMessage}</AlertDescription>
                </Alert>
            ) : null}

            {drafts.length > 0 ? (
            <ul className={style({display: 'grid', gap: 12})}>
            {drafts.map((draft, index) => (
                <li
                    className={style({display: 'grid', gap: 12, borderRadius: 'xl', backgroundColor: 'neutral-subtle', padding: 16, gridTemplateColumns: {default: 'auto', sm: '1fr 1fr auto'}, alignItems: {sm: 'end'}})}
                    key={`rule-${index}`}
                >
                    <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor={`rule-scope-${index}`}>{t(m.bereichRegel, {number: index + 1})}</Label>
                    <SelectControl
                        id={`rule-scope-${index}`}
                        onChange={(event) =>
                            updateDraft(index, {
                                scopeType: event.target
                                    .value as ProductAccessScopeType,
                                scopeId: '',
                            })
                        }
                        value={draft.scopeType}
                    >
                        {RULE_SCOPES.map((scope) => (
                            <option key={scope} value={scope}>
                                {productScopeLabel(scope, labels)}
                            </option>
                        ))}
                    </SelectControl>
                    </div>
                    {draft.scopeType === 'ALL_PODCASTS' ? (
                        <p className={style({fontSize: 'body-sm', color: 'neutral-subdued', paddingBottom: {sm: 8}})}>
                            {m.giltAllePodcasts}
                        </p>
                    ) : null}
                    {draft.scopeType === 'PODCAST_SERIES' ? (
                        <div className={style({display: 'grid', gap: 8})}>
                        <Label htmlFor={`rule-target-${index}`}>{m.sendungLabel}</Label>
                        <SelectControl
                            id={`rule-target-${index}`}
                            onChange={(event) =>
                                updateDraft(index, {scopeId: event.target.value})
                            }
                            value={draft.scopeId}
                        >
                            <option value="">{m.sendungWaehlen}</option>
                            {series.map((item) => (
                                <option key={item.id} value={item.id}>
                                    {item.title}
                                </option>
                            ))}
                        </SelectControl>
                        </div>
                    ) : null}
                    {draft.scopeType === 'FORMAT' ? (
                        <div className={style({display: 'grid', gap: 8})}>
                        <Label htmlFor={`rule-target-${index}`}>{productScopeLabel('FORMAT', labels)}</Label>
                        <SelectControl
                            id={`rule-target-${index}`}
                            onChange={(event) =>
                                updateDraft(index, {scopeId: event.target.value})
                            }
                            value={draft.scopeId}
                        >
                            <option value="">{m.formatWaehlen}</option>
                            {formats.map((item) => (
                                <option key={item.id} value={item.id}>
                                    {item.name}
                                </option>
                            ))}
                        </SelectControl>
                        </div>
                    ) : null}
                    {draft.scopeType === 'DIGITAL_ASSET' ? (
                        <div className={style({display: 'grid', gap: 8})}>
                        <Label htmlFor={`rule-target-${index}`}>{dict.media.referenzDigitalPublication}</Label>
                        <SelectControl
                            id={`rule-target-${index}`}
                            onChange={(event) =>
                                updateDraft(index, {scopeId: event.target.value})
                            }
                            value={draft.scopeId}
                        >
                            <option value="">{m.dateiWaehlen}</option>
                            {documents.map((asset) => (
                                <option key={asset.id} value={asset.id}>
                                    {asset.originalFilename ?? t(m.datei, {'asset.id': asset.id})}
                                </option>
                            ))}
                        </SelectControl>
                        </div>
                    ) : null}
                    {draft.scopeType === 'CATEGORY' ? (
                        <div className={style({display: 'grid', gap: 8})}>
                        <Label htmlFor={`rule-target-${index}`}>{m.kategorieLabel}</Label>
                        <SelectControl
                            id={`rule-target-${index}`}
                            onChange={(event) =>
                                updateDraft(index, {scopeId: event.target.value})
                            }
                            value={draft.scopeId}
                        >
                            <option value="">{m.kategorieWaehlen}</option>
                            {categories.map((item) => (
                                <option key={item.id} value={item.id}>
                                    {item.name}
                                </option>
                            ))}
                        </SelectControl>
                        </div>
                    ) : null}
                    <div>
                    <Button
                        onClick={() =>
                            setDrafts((current) =>
                                current.filter((_, draftIndex) => draftIndex !== index),
                            )
                        }
                        type="button"
                        variant="outline"
                    >
                        {m.entfernen}
                    </Button>
                    </div>
                </li>
            ))}
            </ul>
            ) : null}

            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                <Button
                    onClick={() =>
                        setDrafts((current) => [
                            ...current,
                            {scopeType: 'ALL_PODCASTS', scopeId: ''},
                        ])
                    }
                    type="button"
                    variant="outline"
                >
                    {m.regelHinzufuegen}
                </Button>
                <Button
                    // Saving before the initial load replaced every rule with an empty list
                    // (the API treats that as delete-all) (#1020).
                    disabled={isSaving || !loaded}
                    onClick={() => void handleSave()}
                    type="button"
                >
                    {isSaving ? dict.common.saving : m.regelnSpeichern}
                </Button>
            </div>
            </CardContent>
        </Card>
    )
}
