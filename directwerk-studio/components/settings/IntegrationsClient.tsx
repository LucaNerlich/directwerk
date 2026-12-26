'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useEffect, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import ConfirmDialog from '@directwerk/ui/components/confirm-dialog'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'

import SelectControl from '@/components/studio/SelectControl'
import {
    connectMailgun,
    disconnectEsp,
    getIntegrationsStatus,
    sendMailgunTest,
} from '@/lib/api/integrationsApi'
import type {IntegrationsStatus} from '@directwerk/api/types'
import {t} from '@/lib/i18n/dictionary'

import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'

export default function IntegrationsClient(): React.JSX.Element {
    const dict = useDictionary()
    const s = dict.settings
    const authRedirect = useAuthRequired()
    const [status, setStatus] = useState<IntegrationsStatus | null>(null)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [isTesting, setIsTesting] = useState(false)
    const [domain, setDomain] = useState('')
    const [fromEmail, setFromEmail] = useState('')
    const [fromName, setFromName] = useState('')
    const [region, setRegion] = useState('EU')
    const [apiKey, setApiKey] = useState('')
    const [reloadToken, setReloadToken] = useState(0)
    const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false)

    useEffect(() => {
        let active = true
        setIsLoading(true)
        setErrorMessage(null)
        getIntegrationsStatus()
            .then((loaded) => {
                if (!active) {
                    return
                }
                setStatus(loaded)
                const mailgun = loaded.emailNotify.mailgun
                if (mailgun !== null) {
                    setDomain(mailgun.domain)
                    setFromEmail(mailgun.fromEmail)
                    setFromName(mailgun.fromName ?? '')
                    setRegion(String(mailgun.region))
                }
                setIsLoading(false)
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (authRedirect(error)) return
                setErrorMessage(
                    error instanceof Error ? error.message : s.integrationenKonntenGeladen,
                )
                setIsLoading(false)
            })
        return () => {
            active = false
        }
    }, [authRedirect, reloadToken])

    async function handleConnect(): Promise<void> {
        setIsSaving(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            await connectMailgun( {
                domain: domain.trim(),
                fromEmail: fromEmail.trim(),
                fromName: fromName.trim() || undefined,
                region,
                apiKey: apiKey.trim(),
            })
            setApiKey('')
            setStatusMessage(s.mailgunVerbundenContentMailsLaufen)
            setReloadToken((value) => value + 1)
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(error instanceof Error ? error.message : s.verbindungFehlgeschlagen)
        } finally {
            setIsSaving(false)
        }
    }

    async function handleDisconnect(): Promise<void> {
        setIsSaving(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            await disconnectEsp()
            setStatusMessage(s.mailgunVerbindungEntferntGiltWiederPlattfor)
            setReloadToken((value) => value + 1)
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(error instanceof Error ? error.message : s.trennenFehlgeschlagen)
        } finally {
            setIsSaving(false)
        }
    }

    async function handleSendTest(): Promise<void> {
        setIsTesting(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            const result = await sendMailgunTest()
            if (result.failedCount > 0) {
                const failedEmails = result.results
                    .filter((row) => row.status === 'FAILED')
                    .map((row) => row.email)
                    .join(', ')
                setErrorMessage(
                    t(s.testEMailTeilweise, {
                        queuedCount: result.queuedCount,
                        failedCount: result.failedCount,
                        failedEmails,
                    }),
                )
            } else {
                setStatusMessage(
                    t(s.testEMailErfolg, {queuedCount: result.queuedCount}),
                )
            }
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : s.testEMailFehlgeschlagen,
            )
        } finally {
            setIsTesting(false)
        }
    }

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader
                    eyebrow={s.eyebrow}
                    title={s.deliveryTitle}
                    description={s.deliveryDescription}
                />
                <Skeleton className={style({height: 128, width: 'full'})} />
            </PageStack>
        )
    }

    const email = status?.emailNotify
    const mailgun = email?.mailgun ?? null

    return (
        <PageStack>
            <PageHeader
                eyebrow={s.eyebrow}
                title={s.deliveryTitle}
                description={s.deliveryDescription}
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

            <Card>
                <CardHeader>
                    <CardTitle>{s.eMailNewsletter}</CardTitle>
                    <CardDescription>
                        {t(s.modulUndSenderStatus, {
                            moduleState: email?.moduleEnabled === true ? s.modulAktiv : s.modulAus,
                            senderState:
                                email?.platformSenderReady === true
                                    ? s.senderBereit
                                    : s.senderNichtBereit,
                            provider: email?.platformProvider ?? '—',
                        })}
                    </CardDescription>
                </CardHeader>
                <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 12, fontSize: 'body-sm'})}>
                    <p>
                        {t(s.eigeneVorlagen, {count: email?.customTemplateCount ?? 0})}{' '}
                        <LocaleLink className={style({textDecoration: 'underline'})} href="/settings/email">
                            {dict.nav.verwaltung.emailTemplates}
                        </LocaleLink>
                        {' · '}
                        <LocaleLink className={style({textDecoration: 'underline'})} href="/write/lists">
                            {dict.nav.write.lists}
                        </LocaleLink>
                    </p>
                    {mailgun !== null ? (
                        <p>
                            {t(s.mailgunVerbundenKurz, {
                                domain: mailgun.domain,
                                fromEmail: mailgun.fromEmail,
                                region: mailgun.region,
                            })}
                        </p>
                    ) : (
                        <p className={style({color: 'neutral-subdued'})}>
                            {s.keinMailgunVerbunden}
                        </p>
                    )}
                </CardContent>
            </Card>

            <section className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                <SectionHeader
                    title={s.mailgunVerbinden}
                    description={s.apiSchluesselVerschluesseltGespeichertDanach}
                />
                <div className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})}>
                    <div className={style({display: 'grid', gap: 8})}>
                        <Label htmlFor="mg-domain">{s.sendingDomainLabel}</Label>
                        <Input
                            disabled={isSaving}
                            id="mg-domain"
                            onChange={(event) => setDomain(event.target.value)}
                            placeholder={s.mailgunDomainPlatzhalter}
                            value={domain}
                        />
                    </div>
                    <div className={style({display: 'grid', gap: 8})}>
                        <Label htmlFor="mg-from">{s.absenderEMailLabel}</Label>
                        <Input
                            disabled={isSaving}
                            id="mg-from"
                            onChange={(event) => setFromEmail(event.target.value)}
                            placeholder={s.mailgunFromPlatzhalter}
                            type="email"
                            value={fromEmail}
                        />
                    </div>
                    <div className={style({display: 'grid', gap: 8})}>
                        <Label htmlFor="mg-name">{s.absendernameLabel}</Label>
                        <Input
                            disabled={isSaving}
                            id="mg-name"
                            onChange={(event) => setFromName(event.target.value)}
                            value={fromName}
                        />
                    </div>
                    <label className={style({display: 'grid', gap: 4, fontSize: 'body-sm'})}>
                        <span>{s.regionLabel}</span>
                        <SelectControl
                            disabled={isSaving}
                            id="mg-region"
                            onChange={(event) => setRegion(event.target.value)}
                            value={region}
                        >
                            <option value="EU">EU</option>
                            <option value="US">US</option>
                        </SelectControl>
                    </label>
                    <div className={style({display: 'grid', gap: 8, gridColumnStart: {default: 'auto', sm: 'span 2'}, gridColumnEnd: {default: 'auto', sm: 'span 2'}})}>
                        <Label htmlFor="mg-key">{s.apiSchluessel}</Label>
                        <Input
                            disabled={isSaving}
                            id="mg-key"
                            onChange={(event) => setApiKey(event.target.value)}
                            placeholder={mailgun?.apiKeyConfigured === true ? s.neuSetzen : 'key-…'}
                            type="password"
                            value={apiKey}
                        />
                    </div>
                </div>
                <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                    <Button disabled={isSaving || isTesting || apiKey.trim().length === 0} onClick={() => void handleConnect()} type="button">
                        {s.mailgunSpeichern}
                    </Button>
                    {mailgun !== null ? (
                        <>
                            <Button
                                disabled={isSaving || isTesting}
                                onClick={() => void handleSendTest()}
                                type="button"
                                variant="secondary"
                            >
                                {isTesting ? s.testEMailWirdGesendet : s.testEMailSenden}
                            </Button>
                            <Button
                                disabled={isSaving || isTesting}
                                onClick={() => setConfirmDisconnectOpen(true)}
                                type="button"
                                variant="outline"
                            >
                                {s.verbindungTrennen}
                            </Button>
                        </>
                    ) : null}
                </div>
            </section>
            <ConfirmDialog
                cancelLabel={dict.common.cancel}
                confirmLabel={s.mailgunTrennen}
                description={s.mailgunTrennenBeschreibung}
                destructive
                onConfirm={() => {
                    void handleDisconnect().finally(() => setConfirmDisconnectOpen(false))
                }}
                onOpenChange={(open) => {
                    if (!open && isSaving) return
                    setConfirmDisconnectOpen(open)
                }}
                open={confirmDisconnectOpen}
                pending={isSaving}
                pendingLabel={s.trennt}
                title={s.mailgunTrennenTitel}
            />
        </PageStack>
    )
}
