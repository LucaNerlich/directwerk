'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'

import {Input} from '@directwerk/ui/components/input'

import {isTenantAdminRole} from '@/lib/api/studioHelpers'
import {useOptionalMe} from '@/lib/auth/MeProvider'

import type {NewsletterListSummary} from '@directwerk/api/types'

interface NewsletterListPickerProps {
    lists: NewsletterListSummary[]
    selectedListIds: Set<number>
    onChange: (ids: Set<number>) => void
    disabled?: boolean
    /** When notify-on-publish is on but nothing is attached. */
    warnMissingAttachment?: boolean
}

/**
 * Multi-select for attaching newsletter lists to an article (Write desk).
 */
export default function NewsletterListPicker({
    lists,
    selectedListIds,
    onChange,
    disabled = false,
    warnMissingAttachment = false,
}: NewsletterListPickerProps): React.JSX.Element {
    const me = useOptionalMe()
    const isTenantAdmin = me !== null && isTenantAdminRole(me.roles)
    return (
        <fieldset className={style({margin: 0, display: 'grid', gap: 8, borderWidth: 0, padding: 0})} disabled={disabled}>
            <legend className={style({fontSize: 'body-sm', fontWeight: 'bold'})}>Newsletter-Listen</legend>
            <p className={style({fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                Mehrfachauswahl. Beim Veröffentlichen mit „Benachrichtigen“ geht die
                E-Mail an aktive Abonnenten der gewählten Listen.
            </p>
            {lists.length === 0 ? (
                <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                    Keine Listen angelegt.{' '}
                    {isTenantAdmin ? (
                        <LocaleLink className={style({textDecoration: 'underline'})} href="/write/lists">
                            Liste anlegen
                        </LocaleLink>
                    ) : null}
                </p>
            ) : (
                <>
                    <ul className={style({display: 'grid', gap: 8})}>
                        {lists.map((list) => (
                            <li key={list.id}>
                                <label className={style({display: 'flex', alignItems: 'start', gap: 8, fontSize: 'body-sm'})}>
                                    <Input
                                        checked={selectedListIds.has(list.id)}
                                        className={style({marginTop: 2, size: 16, flexShrink: 0})}
                                        disabled={disabled}
                                        onChange={(event) => {
                                            const next = new Set(selectedListIds)
                                            if (event.target.checked) {
                                                next.add(list.id)
                                            } else {
                                                next.delete(list.id)
                                            }
                                            onChange(next)
                                        }}
                                        type="checkbox"
                                    />
                                    <span className={style({minWidth: 0})}>
                                        <span className={style({fontWeight: 'medium'})}>{list.name}</span>
                                        <span className={style({display: 'block', fontSize: 'ui-xs', fontWeight: 'normal', color: 'neutral-subdued'})}>
                                            {list.slug}
                                            {' · '}
                                            {list.activeCount} aktiv
                                            {list.pendingCount > 0
                                                ? ` · ${list.pendingCount} ausstehend`
                                                : ''}
                                        </span>
                                    </span>
                                </label>
                            </li>
                        ))}
                    </ul>
                    {warnMissingAttachment ? (
                        <p className={style({fontSize: 'ui-xs', color: 'notice-900'})} role="status">
                            Benachrichtigen ist an, aber keine Liste angehängt — es wird
                            keine Newsletter-Mail gesendet.
                        </p>
                    ) : null}
                </>
            )}
        </fieldset>
    )
}
