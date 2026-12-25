'use client'
import ButtonLink from '@/components/ButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {usePathname} from 'next/navigation'
import type {ReactNode} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'

import {DetailSkeleton} from '@/components/ContentLoadingSkeleton'
import {loginHref} from '@/lib/auth/loginHref'
import {unlockHref} from '@/lib/catalog/unlock'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'

export interface DetailNotFound {
    title: string
    description: string
}

/**
 * Inline locked-content panel shared by the episode and article detail pages:
 * no bare text, no destructive alert — Anmelden / Mitgliedschaft actions plus
 * an optional retry.
 */
export function DetailLockedPanel({
    title,
    description,
    isAuthenticated,
}: {
    title: string
    description?: ReactNode
    isAuthenticated: boolean
}): React.JSX.Element {
    const lang = useLocale()
    const pathname = usePathname()
    const {common, nav} = useDictionary()
    return (
        <section className={style({display: 'flex', flexDirection: 'column', gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 20})}>
            <SectionHeader title={title} />
            {description !== undefined ? (
                <div className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{description}</div>
            ) : null}
            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                {!isAuthenticated ? (
                    <ButtonLink href={loginHref(lang, pathname)}>
                        {nav.login}
                    </ButtonLink>
                ) : null}
                <ButtonLink
                    variant={isAuthenticated ? 'default' : 'outline'} href={unlockHref(lang)}>
                    {common.viewMembership}
                </ButtonLink>
            </div>
        </section>
    )
}

/**
 * Shared shell for the episode and article detail clients: back link, loading
 * skeleton, transport-error alert with retry, and a paid-gate / not-found
 * `EmptyState` with Anmelden / Mitgliedschaft / retry actions.
 */
export default function DetailShell({
    backHref,
    backLabel,
    isLoading,
    isAuthenticated,
    errorMessage,
    onRetry,
    notFound,
    children,
}: {
    backHref: string
    backLabel: string
    isLoading: boolean
    isAuthenticated: boolean
    errorMessage: string | null
    onRetry: () => void
    notFound: DetailNotFound | null
    children?: ReactNode
}): React.JSX.Element {
    const lang = useLocale()
    const pathname = usePathname()
    const {common, nav} = useDictionary()
    return (
        <PageStack className="dw-page-container">
            <Link
                className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}
                href={backHref}
            >
                {backLabel}
            </Link>
            {isLoading ? <DetailSkeleton /> : null}
            {errorMessage !== null ? (
                <div className={style({display: 'flex', maxWidth: 768, flexDirection: 'column', gap: 12})}>
                    <Alert variant="destructive">
                        <AlertDescription>{errorMessage}</AlertDescription>
                    </Alert>
                    <div>
                        <Button onClick={onRetry} type="button" variant="outline">
                            {common.retry}
                        </Button>
                    </div>
                </div>
            ) : null}
            {!isLoading && errorMessage === null && notFound !== null ? (
                <EmptyState
                    title={notFound.title}
                    description={notFound.description}
                    action={
                        <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8})}>
                            {!isAuthenticated ? (
                                <ButtonLink href={loginHref(lang, pathname)}>
                                    {nav.login}
                                </ButtonLink>
                            ) : null}
                            <ButtonLink href={unlockHref(lang)} variant={isAuthenticated ? 'default' : 'outline'}>
                                {common.viewMembership}
                            </ButtonLink>
                            <Button onClick={onRetry} type="button" variant="ghost">
                                {common.retry}
                            </Button>
                        </div>
                    }
                />
            ) : null}
            {!isLoading && errorMessage === null && notFound === null
                ? children
                : null}
        </PageStack>
    )
}
