'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {useState} from 'react'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'
import {tenantBrandImageSrc} from '@/lib/site/tenantBrandImageSrc'
import type {StudioWorkspace} from '@directwerk/api/types'

interface WorkspaceChooserProps {
    workspaces: StudioWorkspace[]
    /** Host of the workspace currently being opened; `null` when idle. */
    openingHost: string | null
    error: string | null
    onSelect: (workspace: StudioWorkspace) => void
    onBack: () => void
}

function workspaceInitial(name: string): string {
    const trimmed = name.trim()
    return trimmed.length > 0 ? trimmed.charAt(0).toUpperCase() : '?'
}

function WorkspaceAvatar({workspace}: {workspace: StudioWorkspace}): React.JSX.Element {
    const [imageFailed, setImageFailed] = useState(false)
    const src = imageFailed
        ? null
        : tenantBrandImageSrc(workspace.faviconUrl, workspace.logoUrl)

    if (src !== null) {
        return (
            <img
                alt=""
                className={style({size: 40, flexShrink: 0, borderRadius: 'full', objectFit: 'cover'})}
                height={40}
                onError={() => {
                    setImageFailed(true)
                }}
                src={src}
                width={40}
            />
        )
    }

    return (
        <span
            aria-hidden="true"
            className={style({display: 'flex', size: 40, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 'full', backgroundColor: 'accent-subtle', fontSize: 'body', fontWeight: 'bold', color: 'accent'})}
        >
            {workspaceInitial(workspace.name)}
        </span>
    )
}

/**
 * Step 2 of studio login: pick which discovered workspace (tenant) to open.
 * Each row shows the tenant at a glance (favicon/logo/initial, name, host) and
 * reports its own opening state so the choice stays responsive for multi-
 * workspace accounts.
 */
export default function WorkspaceChooser({
    workspaces,
    openingHost,
    error,
    onSelect,
    onBack,
}: WorkspaceChooserProps): React.JSX.Element {
    const dict = useDictionary()
    const isOpening = openingHost !== null

    return (
        <div className={style({display: 'grid', gap: 16})}>
            <ul aria-label={dict.auth.availableWorkspaces} className={style({display: 'grid', gap: 8})}>
                {workspaces.map((workspace) => {
                    const isActive = openingHost === workspace.host
                    return (
                        <li key={workspace.tenantId}>
                            <Button
                                aria-label={t(dict.auth.openWorkspace, {
                                    'workspace.name': workspace.name,
                                    'workspace.host': workspace.host,
                                })}
                                className={style({height: 'auto', width: 'full', justifyContent: 'start', gap: 12, padding: 12, textAlign: 'start'})}
                                disabled={isOpening}
                                onClick={() => {
                                    onSelect(workspace)
                                }}
                                type="button"
                                variant="outline"
                            >
                                <WorkspaceAvatar workspace={workspace} />
                                <span className={style({display: 'flex', minWidth: 0, flexGrow: 1, flexBasis: 0, flexDirection: 'column', alignItems: 'start', gap: 2})}>
                                    <span className={style({width: 'full', truncate: true, fontWeight: 'medium'})}>
                                        {workspace.name}
                                    </span>
                                    <span
                                        className={style({width: 'full', truncate: true, fontSize: 'ui-xs', color: 'neutral-subdued'})}
                                        title={workspace.host}
                                    >
                                        {workspace.host}
                                    </span>
                                </span>
                                {isActive ? (
                                    <span
                                        aria-live="polite"
                                        className={style({flexShrink: 0, fontSize: 'ui-xs', color: 'neutral-subdued'})}
                                        role="status"
                                    >
                                        {dict.auth.opening}
                                    </span>
                                ) : null}
                            </Button>
                        </li>
                    )
                })}
            </ul>
            {error !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            ) : null}
            <Button
                disabled={isOpening}
                onClick={onBack}
                type="button"
                variant="ghost"
            >
                {dict.auth.back}
            </Button>
        </div>
    )
}
