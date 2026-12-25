'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {usePathname} from 'next/navigation'

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {deskHome, hasDesk} from '@/lib/api/client'
import {useOptionalMe} from '@/lib/auth/MeProvider'
import {setLastActiveDesk} from '@/lib/studio/activeDeskStorage'
import {useActiveDesk} from '@/lib/studio/useActiveDesk'
import type {SiteConfig, StudioDesk} from '@directwerk/api/types'

/**
 * Builds the CSS classes for a desk tab based on its active state.
 *
 * @param active - Whether the tab is currently active
 * @returns The CSS class string for the tab
 */
const tabStyles = style({
    display: 'flex',
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'default',
    paddingX: 8,
    paddingY: 8,
    font: 'ui-xs',
    fontWeight: {
        default: 'medium',
        isActive: 'bold',
    },
    textDecoration: 'none',
    outlineStyle: 'none',
    backgroundColor: {
        default: 'transparent',
        isActive: 'layer-1',
    },
    color: {
        default: 'neutral-subdued',
        isActive: 'neutral',
    },
    boxShadow: {
        default: 'none',
        isActive: 'elevated',
    },
})

export default function DeskSwitcher({config}: {config: SiteConfig}): React.JSX.Element | null {
    const activeDesk = useActiveDesk(config)
    const me = useOptionalMe()
    const dict = useDictionary()
    usePathname() // keep desk highlighting reactive to navigations

    if (!hasDesk(config, 'WRITE') || !hasDesk(config, 'PODCAST')) {
        return null
    }

    const persistDesk = (desk: StudioDesk): void => {
        setLastActiveDesk(desk, {
            tenantId: me?.tenantId ?? null,
            tenantSlug: config.tenant.slug,
        })
    }

    return (
        <nav
            aria-label={dict.shell.desksAria}
            className={style({display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4, borderRadius: 'lg', backgroundColor: 'neutral-subtle', padding: 4, fontSize: 'ui-xs', fontWeight: 'medium'})}
        >
            <LocaleLink
                aria-current={activeDesk === 'WRITE' ? 'page' : undefined}
                className={tabStyles({isActive: activeDesk === 'WRITE'}) + ' dw-focus-ring'}
                href={deskHome('WRITE')}
                onClick={() => persistDesk('WRITE')}
            >
                {dict.desks.write}
            </LocaleLink>
            <LocaleLink
                aria-current={activeDesk === 'PODCAST' ? 'page' : undefined}
                className={tabStyles({isActive: activeDesk === 'PODCAST'}) + ' dw-focus-ring'}
                href={deskHome('PODCAST')}
                onClick={() => persistDesk('PODCAST')}
            >
                {dict.desks.podcast}
            </LocaleLink>
        </nav>
    )
}
