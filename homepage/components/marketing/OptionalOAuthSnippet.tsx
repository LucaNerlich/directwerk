'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useState} from 'react'

import {Button} from '@directwerk/ui/components/button'

import CodeBlock from '@/components/marketing/CodeBlock'
import {OAUTH_TOKEN_CURL} from '@/lib/api-docs/snippets'

export default function OptionalOAuthSnippet({
    showLabel,
    hideLabel,
    copyLabel,
    copiedLabel,
    note,
}: {
    showLabel: string
    hideLabel: string
    copyLabel: string
    copiedLabel: string
    note: string
}): React.JSX.Element {
    const [open, setOpen] = useState(false)

    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
            <Button
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
                variant="outline"
            >
                {open ? hideLabel : showLabel}
            </Button>
            {open ? (
                <>
                    <CodeBlock
                        code={OAUTH_TOKEN_CURL}
                        copyLabel={copyLabel}
                        copiedLabel={copiedLabel}
                        label="POST /oauth2/token"
                    />
                    <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{note}</p>
                </>
            ) : null}
        </div>
    )
}
