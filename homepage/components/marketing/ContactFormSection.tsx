'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {useState} from 'react'

import ButtonLink from '@/components/ButtonLink'
import {Button} from '@directwerk/ui/components/button'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import {Textarea} from '@directwerk/ui/components/textarea'

import AltchaWidget from '@/components/marketing/AltchaWidget'
import {useLocale} from '@/components/i18n/LocaleProvider'
import {hrefFor} from '@/lib/i18n/pathname'
import {API_URL} from '@/lib/marketing/constants'

type FormStatus = 'idle' | 'submitting' | 'success' | 'error'

type AltchaElement = HTMLElement & {
    reset?: () => void
}

/**
 * Renders the contact form section for submitting inquiries.
 */
export default function ContactFormSection(): React.JSX.Element {
    const {lang, dictionary} = useLocale()
    const copy = dictionary.contact
    const [status, setStatus] = useState<FormStatus>('idle')
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [captchaVerified, setCaptchaVerified] = useState(false)
    const [altchaWidget, setAltchaWidget] = useState<AltchaElement | null>(null)

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault()
        setStatus('submitting')
        setErrorMessage(null)

        const form = event.currentTarget
        const formData = new FormData(form)
        const altchaPayload = formData.get('altcha')

        if (typeof altchaPayload !== 'string' || altchaPayload.length === 0) {
            altchaWidget?.reset?.()
            setCaptchaVerified(false)
            setStatus('error')
            setErrorMessage(copy.captchaRequired)
            return
        }

        try {
            const response = await fetch(`${API_URL}/api/v1/public/contact`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: formData.get('name'),
                    email: formData.get('email'),
                    message: formData.get('message'),
                    altcha: altchaPayload,
                }),
            })

            if (!response.ok) {
                const body = (await response.json().catch(() => null)) as {
                    errors?: Array<{code?: string; message?: string}>
                } | null
                const code = body?.errors?.[0]?.code
                const known =
                    code && Object.prototype.hasOwnProperty.call(copy.errors, code)
                        ? copy.errors[code as keyof typeof copy.errors]
                        : undefined
                throw new Error(known ?? copy.errors.default)
            }

            form.reset()
            altchaWidget?.reset?.()
            setCaptchaVerified(false)
            setStatus('success')
        } catch (error) {
            altchaWidget?.reset?.()
            setCaptchaVerified(false)
            setStatus('error')
            setErrorMessage(
                error instanceof Error ? error.message : copy.errors.default,
            )
        }
    }

    return (
        <section className="marketing-section" id="contact">
            <div className="marketing-container">
                <div className={style({borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'accent', paddingX: {default: 32, sm: 48}, paddingY: 48, color: 'white'})}>
                    <p className={style({fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'white'})}>
                        {copy.eyebrow}
                    </p>
                    <h2 className={style({marginTop: 16, maxWidth: 576, textWrap: 'balance', fontSize: 'heading-2xl', fontWeight: 'bold'})}>
                        {copy.title}
                    </h2>
                    <p className={style({marginTop: 16, maxWidth: 512, color: 'white'})}>{copy.body}</p>

                    <form className={style({marginTop: 32, display: 'grid', maxWidth: 576, gap: 16})} onSubmit={handleSubmit}>
                        <div className={style({display: 'grid', gap: 8})}>
                            <Label className={style({color: 'white'})} htmlFor="contact-name">
                                {copy.name}
                            </Label>
                            <Input
                                autoComplete="name"
                                className="contact-input-light"
                                id="contact-name"
                                maxLength={120}
                                name="name"
                                required
                            />
                        </div>
                        <div className={style({display: 'grid', gap: 8})}>
                            <Label className={style({color: 'white'})} htmlFor="contact-email">
                                {copy.email}
                            </Label>
                            <Input
                                autoComplete="email"
                                className="contact-input-light"
                                id="contact-email"
                                maxLength={254}
                                name="email"
                                required
                                type="email"
                            />
                        </div>
                        <div className={style({display: 'grid', gap: 8})}>
                            <Label className={style({color: 'white'})} htmlFor="contact-message">
                                {copy.message}
                            </Label>
                            <Textarea
                                className="contact-input-light"
                                id="contact-message"
                                maxLength={5000}
                                name="message"
                                required
                            />
                        </div>

                        <div className="contact-altcha">
                            <AltchaWidget
                                failureLabel={copy.altchaFailed}
                                onVerifiedChange={setCaptchaVerified}
                                widgetRef={setAltchaWidget}
                            />
                        </div>

                        {status === 'success' ? (
                            <p className={style({fontSize: 'body-sm', color: 'white'})} role="status">
                                {copy.success}
                            </p>
                        ) : null}

                        {status === 'error' && errorMessage ? (
                            <p className={style({borderRadius: 'default', backgroundColor: 'negative', paddingX: 12, paddingY: 8, fontSize: 'body-sm', color: 'white'})} role="alert">
                                {errorMessage}
                            </p>
                        ) : null}

                        <div className={style({display: 'flex', flexWrap: 'wrap', gap: 12})}>
                            <Button
                                disabled={status === 'submitting' || !captchaVerified}
                                size="lg"
                                staticColor="white"
                                type="submit"
                                variant="secondary"
                            >
                                {status === 'submitting' ? copy.submitting : copy.submit}
                            </Button>
                            <ButtonLink
                                href={hrefFor(lang, '/developers')}
                                size="lg"
                                staticColor="white"
                                variant="outline"
                            >
                                {copy.apiExcerpt}
                            </ButtonLink>
                        </div>
                    </form>
                </div>
            </div>
        </section>
    )
}
