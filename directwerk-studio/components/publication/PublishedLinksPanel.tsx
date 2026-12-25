'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Button} from '@directwerk/ui/components/button'

import {useState} from 'react'

import {safeLinkHref} from '@/lib/url/safeUrl'


interface PublishedLink {
    label: string
    url: string
}

interface PublishedLinksPanelProps {
    title: string
    links: PublishedLink[]
    hint?: string
}

async function copyUrl(url: string): Promise<void> {
    await navigator.clipboard.writeText(url)
}

export default function PublishedLinksPanel({
    title,
    links,
    hint,
}: PublishedLinksPanelProps): React.JSX.Element | null {
    const [copiedUrl, setCopiedUrl] = useState<string | null>(null)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)

    if (links.length === 0 && hint === undefined) {
        return null
    }

    return (
        <section
            aria-label={title}
            className={style({display: 'grid', gap: 12, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'neutral-subtle', padding: 16})}
        >
            <p className={style({fontSize: 'body-sm', fontWeight: 'bold'})}>{title}</p>
            {links.map((link) => (
                <div className={style({display: 'grid', gap: 4})} key={link.url}>
                    <p className={style({fontSize: 'ui-xs', fontWeight: 'medium', color: 'neutral-subdued'})}>{link.label}</p>
                    <p className={style({wordBreak: 'break-all', fontSize: 'ui-xs'})}>
                        <code>{link.url}</code>
                    </p>
                    <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                        {safeLinkHref(link.url) !== null ? (
                            <a
                                className={style({fontSize: 'body-sm', fontWeight: 'medium', color: 'accent'})}
                                href={link.url}
                                rel="noreferrer"
                                target="_blank"
                            >
                                Öffnen
                            </a>
                        ) : null}
                        <Button
                            onClick={() => {
                                setErrorMessage(null)
                                void copyUrl(link.url)
                                    .then(() => {
                                        setCopiedUrl(link.url)
                                    })
                                    .catch(() => {
                                        setErrorMessage('Kopieren fehlgeschlagen.')
                                    })
                            }}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {copiedUrl === link.url ? 'Kopiert!' : 'Kopieren'}
                        </Button>
                    </div>
                    {copiedUrl === link.url ? (
                        <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} role="status">
                            Link kopiert.
                        </p>
                    ) : null}
                </div>
            ))}
            {hint !== undefined ? <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>{hint}</p> : null}
            {errorMessage !== null ? (
                <p className={style({fontSize: 'ui-xs', color: 'negative'})} role="alert">
                    {errorMessage}
                </p>
            ) : null}
        </section>
    )
}
