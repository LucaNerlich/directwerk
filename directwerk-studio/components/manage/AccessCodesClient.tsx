'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import SelectControl from '@/components/studio/SelectControl'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import type {EntityListViewItem} from '@directwerk/ui/components/entity-list-view'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'
import {useEffect, useState, type FormEvent} from 'react'
import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {useTwoStepConfirm} from '@/lib/hooks/useTwoStepConfirm'

import {
    createAccessCodes,
    deactivateAccessCode,
    listAccessCodes,
    listProducts,
} from '@/lib/api/subscriptionApi'
import type {AccessCode, SubscriptionProduct} from '@directwerk/api/types'

const PAGE_SIZE = 50
const MAX_COUNT = 100
const MAX_DURATION_DAYS = 3650

export interface AccessCodeFormValues {
    productId: string
    durationDays: string
    count: string
}

export interface AccessCodeValidationMessages {
    missingLevel: string
    durationRange: string
    countRange: string
}

const DEFAULT_ACCESS_CODE_VALIDATION_MESSAGES: AccessCodeValidationMessages = {
    missingLevel: 'Bitte eine Stufe wählen.',
    durationRange: `Dauer muss zwischen 1 und ${MAX_DURATION_DAYS} Tagen liegen.`,
    countRange: `Anzahl muss zwischen 1 und ${MAX_COUNT} liegen.`,
}

export function validateAccessCodeForm(
    values: AccessCodeFormValues,
    messages: AccessCodeValidationMessages = DEFAULT_ACCESS_CODE_VALIDATION_MESSAGES,
): {ok: true; productId: number; durationDays: number; count: number} | {ok: false; error: string} {
    const productId = Number.parseInt(values.productId, 10)
    if (!Number.isSafeInteger(productId) || productId < 1) {
        return {ok: false, error: messages.missingLevel}
    }
    const durationDays = Number.parseInt(values.durationDays, 10)
    if (!Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > MAX_DURATION_DAYS) {
        return {ok: false, error: messages.durationRange}
    }
    const count = Number.parseInt(values.count, 10)
    if (!Number.isSafeInteger(count) || count < 1 || count > MAX_COUNT) {
        return {ok: false, error: messages.countRange}
    }
    return {ok: true, productId, durationDays, count}
}

function isLevelProduct(product: SubscriptionProduct): boolean {
    return product.active && product.offeringType === 'LEVEL'
}

function reconcileProductSelection(
    products: SubscriptionProduct[],
    current: string,
): string {
    if (products.some((product) => String(product.id) === current)) {
        return current
    }
    return products[0] ? String(products[0].id) : ''
}

export default function AccessCodesClient(): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.manage
    const authRedirect = useAuthRequired()
    const {viewMode, setViewMode} = useListViewMode()
    const {pending: pendingDeactivateId, arm: armDeactivate, reset: resetDeactivate} =
        useTwoStepConfirm<number>()

    const [products, setProducts] = useState<SubscriptionProduct[]>([])
    const [codes, setCodes] = useState<AccessCode[]>([])
    const [codePage, setCodePage] = useState(0)
    const [codeTotal, setCodeTotal] = useState(0)
    const [productId, setProductId] = useState('')
    const [durationDays, setDurationDays] = useState('30')
    const [count, setCount] = useState('1')
    const [reloadToken, setReloadToken] = useState(0)
    const [isLoading, setIsLoading] = useState(true)
    const [isBusy, setIsBusy] = useState(false)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)
    const [copiedCodeId, setCopiedCodeId] = useState<number | null>(null)

    useEffect(() => {
        let active = true
        setIsLoading(true)
        setLoadError(null)
        Promise.all([listProducts(), listAccessCodes(codePage, PAGE_SIZE)])
            .then(([loadedProducts, codePageResult]) => {
                if (!active) {
                    return
                }
                const levels = loadedProducts.filter(isLevelProduct)
                setProducts(levels)
                setProductId((current) => reconcileProductSelection(levels, current))
                setCodes(codePageResult.content)
                setCodeTotal(codePageResult.totalElements)
                setIsLoading(false)
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (authRedirect(error)) return
                setLoadError(
                    error instanceof Error ? error.message : m.accessCodesLoadFailed,
                )
                setIsLoading(false)
            })
        return () => {
            active = false
        }
    }, [authRedirect, codePage, reloadToken, m.accessCodesLoadFailed])

    async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault()
        setErrorMessage(null)
        setStatusMessage(null)
        const validation = validateAccessCodeForm(
            {productId, durationDays, count},
            {
                missingLevel: m.accessCodesBitteStufeWaehlen,
                durationRange: t(m.accessCodesDauerBereich, {maxDurationDays: MAX_DURATION_DAYS}),
                countRange: t(m.accessCodesAnzahlBereich, {maxCount: MAX_COUNT}),
            },
        )
        if (!validation.ok) {
            setErrorMessage(validation.error)
            return
        }
        setIsBusy(true)
        try {
            const created = await createAccessCodes({
                productId: validation.productId,
                durationDays: validation.durationDays,
                count: validation.count,
            })
            setStatusMessage(t(m.accessCodesCreated, {count: created.length}))
            setCount('1')
            setCodePage(0)
            setReloadToken((value) => value + 1)
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : m.accessCodesCreateFailed,
            )
        } finally {
            setIsBusy(false)
        }
    }

    async function handleCopy(code: AccessCode): Promise<void> {
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            await navigator.clipboard.writeText(code.code)
            setCopiedCodeId(code.id)
            setStatusMessage(m.accessCodesCopied)
        } catch {
            setErrorMessage(m.accessCodesCopyFailed)
        }
    }

    async function handleDeactivate(code: AccessCode): Promise<void> {
        if (!armDeactivate(code.id)) {
            setStatusMessage(m.accessCodesDeactivateConfirm)
            return
        }
        setIsBusy(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            await deactivateAccessCode(code.id)
            resetDeactivate()
            setStatusMessage(m.accessCodesDeactivated)
            setReloadToken((value) => value + 1)
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : m.accessCodesDeactivateFailed,
            )
        } finally {
            setIsBusy(false)
            resetDeactivate()
        }
    }

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader
                    eyebrow={m.accessCodesEyebrow}
                    title={m.accessCodesTitle}
                    description={m.accessCodesDescription}
                />
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">
                    {m.accessCodesLoading}
                </p>
                <div className={style({display: 'grid', gap: 12})} aria-hidden="true">
                    <Skeleton className={style({height: 96, width: 'full', maxWidth: 576})} />
                    <Skeleton className={style({height: 80, width: 'full'})} />
                </div>
            </PageStack>
        )
    }

    const codeItems: EntityListViewItem[] = codes.map((code) => {
        const isRedeemed = code.redeemedAt !== null
        const meta = t(m.accessCodeMeta, {
            product: code.productTitle,
            days: code.durationDays,
        })
        const redeemedText =
            isRedeemed && code.redeemedByEmail !== null
                ? ` · ${t(m.accessCodeRedeemedBy, {
                      email: code.redeemedByEmail,
                      date: code.redeemedAt!.slice(0, 10),
                  })}`
                : ''
        return {
            id: code.id,
            title: code.code,
            description: `${meta}${redeemedText}`,
            trailing: (
                <Badge
                    variant={
                        isRedeemed ? 'secondary' : code.active ? 'secondary' : 'outline'
                    }
                >
                    {isRedeemed
                        ? m.accessCodeRedeemed
                        : code.active
                          ? dict.common.active
                          : dict.common.inactive}
                </Badge>
            ),
            actions: (
                <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                    <Button
                        disabled={isBusy}
                        onClick={() => void handleCopy(code)}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {copiedCodeId === code.id ? m.accessCodesCopiedButton : m.accessCodesCopy}
                    </Button>
                    {code.active && !isRedeemed ? (
                        <Button
                            disabled={isBusy}
                            onClick={() => void handleDeactivate(code)}
                            size="sm"
                            type="button"
                            variant={pendingDeactivateId === code.id ? 'destructive' : 'outline'}
                        >
                            {pendingDeactivateId === code.id
                                ? m.accessCodesDeactivateConfirm
                                : m.accessCodesDeactivate}
                        </Button>
                    ) : null}
                </div>
            ),
        }
    })

    return (
        <PageStack>
            <PageHeader
                eyebrow={m.accessCodesEyebrow}
                title={m.accessCodesTitle}
                description={m.accessCodesDescription}
                actions={
                    <LocaleButtonLink variant="outline" href={"/manage/grants"}>
                        {m.grantsTitle}
                    </LocaleButtonLink>
                }
            />

            {loadError !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{loadError}</AlertDescription>
                    <Button
                        className={style({marginTop: 12})}
                        onClick={() => setReloadToken((value) => value + 1)}
                        type="button"
                        variant="outline"
                    >
                        {dict.common.retry}
                    </Button>
                </Alert>
            ) : null}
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

            {products.length === 0 ? (
                <EmptyState
                    title={m.accessCodesNoProductsTitle}
                    description={m.accessCodesNoProductsDescription}
                    action={
                        <LocaleButtonLink href={"/manage/products/new"}>
                            {m.createProduct}
                        </LocaleButtonLink>
                    }
                />
            ) : (
                <Card className={style({maxWidth: 576})}>
                    <CardHeader>
                        <CardTitle>{m.createAccessCodesTitle}</CardTitle>
                        <CardDescription>{m.createAccessCodesDescription}</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form
                            className={style({display: 'grid', gap: 20})}
                            onSubmit={(event) => void handleCreate(event)}
                        >
                            <div className={style({display: 'grid', gap: 8})}>
                                <Label htmlFor="access-code-product">{m.accessCodeProduct}</Label>
                                <SelectControl
                                    id="access-code-product"
                                    onChange={(event) => setProductId(event.target.value)}
                                    required
                                    value={productId}
                                >
                                    {products.map((product) => (
                                        <option key={product.id} value={product.id}>
                                            {product.title}
                                        </option>
                                    ))}
                                </SelectControl>
                            </div>
                            <div className={style({display: 'grid', gap: 8})}>
                                <Label htmlFor="access-code-duration">{m.accessCodeDurationDays}</Label>
                                <Input
                                    id="access-code-duration"
                                    max={MAX_DURATION_DAYS}
                                    min={1}
                                    onChange={(event) => setDurationDays(event.target.value)}
                                    required
                                    type="number"
                                    value={durationDays}
                                />
                            </div>
                            <div className={style({display: 'grid', gap: 8})}>
                                <Label htmlFor="access-code-count">{m.accessCodeCount}</Label>
                                <Input
                                    id="access-code-count"
                                    max={MAX_COUNT}
                                    min={1}
                                    onChange={(event) => setCount(event.target.value)}
                                    required
                                    type="number"
                                    value={count}
                                />
                            </div>
                            <div>
                                <Button disabled={isBusy} type="submit">
                                    {isBusy ? '…' : m.accessCodesCreateButton}
                                </Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            )}

            <section
                aria-labelledby="access-codes-list-heading"
                className={style({display: 'flex', flexDirection: 'column', gap: 16})}
            >
                <SectionHeader
                    id="access-codes-list-heading"
                    title={t(m.accessCodesListTitle, {total: codeTotal})}
                    description={t(m.accessCodesListDescription, {
                        page: codePage + 1,
                        shown: codes.length,
                        total: codeTotal,
                    })}
                />
                {codes.length > 0 ? (
                    <EntityListSection
                        ariaLabel={m.accessCodesTitle}
                        items={codeItems}
                        onViewModeChange={setViewMode}
                        showSelection={false}
                        viewMode={viewMode}
                    />
                ) : (
                    <EmptyState
                        title={m.accessCodesEmptyTitle}
                        description={m.accessCodesEmptyDescription}
                    />
                )}
                <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                    <Button
                        aria-label={m.previousPage}
                        disabled={codePage === 0}
                        onClick={() => setCodePage((current) => Math.max(0, current - 1))}
                        type="button"
                        variant="outline"
                    >
                        {m.previousPage}
                    </Button>
                    <Button
                        aria-label={m.nextPage}
                        disabled={(codePage + 1) * PAGE_SIZE >= codeTotal}
                        onClick={() => setCodePage((current) => current + 1)}
                        type="button"
                        variant="outline"
                    >
                        {m.nextPage}
                    </Button>
                </div>
            </section>
        </PageStack>
    )
}
