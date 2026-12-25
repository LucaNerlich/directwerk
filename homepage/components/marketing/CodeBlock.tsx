'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Button} from '@directwerk/ui/components/button'
import {useCopyToClipboard} from '@directwerk/ui/hooks/use-copy-to-clipboard'

export default function CodeBlock({
    code,
    label,
    copyLabel,
    copiedLabel,
}: {
    code: string
    label?: string
    /** Issue #349: the button labels were hardcoded German and rendered on /en too. */
    copyLabel: string
    copiedLabel: string
}): React.JSX.Element {
    const {state, copy} = useCopyToClipboard()

    return (
        <div className={style({overflow: 'hidden', borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'neutral-subtle'})}>
            <div className={style({display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', paddingX: 16, paddingY: 8})}>
                <span className={style({fontSize: 'ui-xs', fontWeight: 'medium', color: 'neutral-subdued'})}>
                    {label}
                </span>
                <Button onClick={() => void copy(code)} size="sm" variant="ghost">
                    {state === 'copied' ? copiedLabel : copyLabel}
                </Button>
            </div>
            <pre className={style({overflowX: 'auto', padding: 16, fontFamily: 'code', fontSize: 'ui-xs', color: 'neutral'})}>
                <code>{code}</code>
            </pre>
        </div>
    )
}
