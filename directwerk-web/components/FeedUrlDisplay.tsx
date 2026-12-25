'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useId, useState} from 'react'

import {Button} from '@directwerk/ui/components/button'
import ButtonLink from '@/components/ButtonLink'
import {isAllowedFeedUrl} from '@directwerk/api/validation/primitives'

import CopyUrlButton from '@/components/CopyUrlButton'
import {useDictionary} from '@/lib/i18n/LocaleProvider'
import {interpolate} from '@/lib/i18n/interpolate'
import type {Dictionary} from '@/lib/i18n/dictionary'

const COLLAPSE_THRESHOLD = 80

function isTokenUrl(url: string): boolean {
    return url.includes('/u/') || url.includes('token=')
}

/**
 * Only https (or loopback http) and same-origin relative URLs are safe as
 * link targets. Anything else (e.g. `javascript:` from a compromised record
 * that bypassed parser validation) renders as text only — no clickable XSS.
 */
function isSafeHref(url: string): boolean {
    if (url.startsWith('/') && !url.startsWith('//')) {
        return true
    }
    return isAllowedFeedUrl(url)
}

function maskedUrl(url: string, common: Dictionary['common']): string {
    try {
        const parsed = new URL(url)
        return `${parsed.protocol}//${parsed.host}${common.maskedUrlSuffix}`
    } catch {
        return common.urlHidden
    }
}

/**
 * Displays a feed URL with optional metadata, copying, safe opening, and privacy masking.
 *
 * @param url - The feed URL to display.
 * @param title - Optional title shown above the URL.
 * @param description - Optional description shown below the title.
 * @param className - Optional CSS class applied to the component container.
 * @returns The rendered feed URL display.
 */
export default function FeedUrlDisplay({
    url,
    title,
    description,
    className,
}: {
    url: string
    title?: string
    description?: string
    className?: string
}): React.JSX.Element {
    const {common} = useDictionary()
    const [visible, setVisible] = useState(
        !isTokenUrl(url) && url.length <= COLLAPSE_THRESHOLD,
    )
    const safeHref = isSafeHref(url)
    const urlId = useId()
    const collapsible = url.length > COLLAPSE_THRESHOLD || isTokenUrl(url)

    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 12}) + (className ? ` ${className}` : '')}>
            <div className={style({minWidth: 0, flexGrow: 1, flexBasis: 0})}>
                {title !== undefined ? <p className={style({fontWeight: 'medium'})}>{title}</p> : null}
                {description !== undefined ? (
                    <p className={style({marginTop: 4, fontSize: 'body-sm', color: 'neutral-subdued'})}>{description}</p>
                ) : null}
            </div>
            <div className={style({display: 'flex', flexShrink: 0, flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                <CopyUrlButton context={title} url={url} />
                {safeHref ? (
                    <ButtonLink
                        aria-label={
                            title === undefined ? undefined : interpolate(common.openWithTitle, {title})
                        }
                        href={url}
                        rel="noreferrer"
                        size="sm"
                        target="_blank"
                        variant="outline"
                    >
                        {common.open}
                    </ButtonLink>
                ) : null}
                {collapsible ? (
                    <Button
                        aria-controls={urlId}
                        aria-expanded={visible}
                        onClick={() => setVisible((current) => !current)}
                        size="sm"
                        type="button"
                        variant="ghost"
                    >
                        {visible ? common.hidePassword : common.showPassword}
                    </Button>
                ) : null}
            </div>
            <p
                className={style({wordBreak: 'break-all', borderRadius: 'default', backgroundColor: 'neutral-subtle', paddingX: 12, paddingY: 8, fontFamily: 'code', fontSize: 'ui-xs', color: 'neutral-subdued'})}
                id={urlId}
            >
                {visible ? url : maskedUrl(url, common)}
            </p>
        </div>
    )
}
