'use client'

import {Button} from '@react-spectrum/s2/Button'
import MenuHamburger from '@react-spectrum/s2/icons/MenuHamburger'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import {useEffect, useRef, useState, type ReactNode} from 'react'

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '#components/dialog'
import {SidebarProvider} from '#components/sidebar'

const SIDEBAR_COOKIE = 'dw-sidebar-open'

function readSidebarOpen(): boolean {
    if (typeof document === 'undefined') {
        return true
    }
    const match = document.cookie.match(new RegExp(`(?:^|; )${SIDEBAR_COOKIE}=([^;]*)`))
    if (match === null) {
        return true
    }
    return match[1] !== '0'
}

function persistSidebarOpen(open: boolean): void {
    if (typeof document === 'undefined') {
        return
    }
    document.cookie = `${SIDEBAR_COOKIE}=${open ? '1' : '0'}; path=/; max-age=31536000; SameSite=Lax`
}

const root = style({display: 'flex', minHeight: 'screen', width: 'full'})
const sidebar = style({
    display: {default: 'none', md: 'flex'},
    width: {default: 240, isCollapsed: 64},
    flexShrink: 0,
    flexDirection: 'column',
    borderEndWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    backgroundColor: 'layer-1',
})
const sidebarHeader = style({padding: 16, borderBottomWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'})
const sidebarContent = style({display: 'flex', flexDirection: 'column', gap: 4, padding: 12, flexGrow: 1, overflowY: 'auto'})
const sidebarFooter = style({padding: 12, borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200'})
const railButton = style({
    display: 'flex',
    minHeight: 32,
    width: 'full',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'default',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    backgroundColor: 'transparent',
    color: 'neutral-subdued',
    fontSize: 'body-sm',
})
const mainColumn = style({display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0, width: 'full'})
const mobileBar = style({
    display: {default: 'flex', md: 'none'},
    position: 'sticky',
    top: 0,
    zIndex: 30,
    alignItems: 'center',
    gap: 12,
    height: 48,
    paddingX: 16,
    borderBottomWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    backgroundColor: 'layer-1',
})
const mobileTitle = style({flexGrow: 1, font: 'ui-sm', fontWeight: 'medium', truncate: true})
const main = style({
    width: 'full',
    maxWidth: 1536,
    marginX: 'auto',
    flexGrow: 1,
    paddingX: {default: 16, sm: 24, lg: 32},
    paddingY: {default: 24, lg: 32},
})
const mobileNav = style({display: 'flex', flexDirection: 'column', gap: 4})

export default function AppShell({
    brand,
    navigation,
    footer,
    children,
    navigationTriggerLabel = 'Navigation öffnen',
    skipLinkLabel = 'Zum Inhalt springen',
    collapseNavLabel = 'Navigation einklappen',
    expandNavLabel = 'Navigation ausklappen',
    mobileSidebarTitle = 'Seitenleiste',
    mobileSidebarDescription = 'Zeigt die mobile Seitenleiste.',
    closeLabel = 'Schließen',
    mobileTitle: mobileTitleText,
    mobilePrimaryAction,
    navigationCloseSignal,
}: {
    brand: ReactNode
    navigation: ReactNode
    footer?: ReactNode
    children: ReactNode
    navigationTriggerLabel?: string
    skipLinkLabel?: string
    collapseNavLabel?: string
    expandNavLabel?: string
    mobileSidebarTitle?: string
    mobileSidebarDescription?: string
    closeLabel?: string
    mobileTitle?: string
    mobilePrimaryAction?: ReactNode
    /** Changing this value (usually the pathname) closes the mobile navigation. */
    navigationCloseSignal?: string
}): React.JSX.Element {
    const [open, setOpen] = useState(true)
    const [mobileOpen, setMobileOpen] = useState(false)
    const previousCloseSignal = useRef(navigationCloseSignal)

    useEffect(() => {
        setOpen(readSidebarOpen())
    }, [])

    useEffect(() => {
        if (previousCloseSignal.current === navigationCloseSignal) {
            return
        }
        previousCloseSignal.current = navigationCloseSignal
        setMobileOpen(false)
    }, [navigationCloseSignal])

    const railLabel = open ? collapseNavLabel : expandNavLabel

    return (
        <SidebarProvider>
            <div className={root}>
                <a className="dw-skip-link" href="#main-content">
                    {skipLinkLabel}
                </a>
                <aside
                    className={sidebar({isCollapsed: !open}) + ' group'}
                    data-collapsible={open ? undefined : 'icon'}
                    data-sidebar="sidebar"
                >
                    <div className={sidebarHeader}>{brand}</div>
                    <div className={sidebarContent}>{navigation}</div>
                    {footer !== undefined ? <div className={sidebarFooter}>{footer}</div> : null}
                    <div className={style({padding: 12})}>
                        <button
                            aria-label={railLabel}
                            className={railButton}
                            onClick={() => {
                                const next = !open
                                setOpen(next)
                                persistSidebarOpen(next)
                            }}
                            title={railLabel}
                            type="button"
                        >
                            <span aria-hidden="true">{open ? '‹' : '›'}</span>
                        </button>
                    </div>
                </aside>
                <div className={mainColumn} data-dw-shell="app-main">
                    <div className={mobileBar} data-dw-shell="app-mobile-bar">
                        <Button
                            aria-label={navigationTriggerLabel}
                            fillStyle="outline"
                            onPress={() => setMobileOpen(true)}
                            size="S"
                            variant="secondary"
                        >
                            <MenuHamburger />
                        </Button>
                        {mobileTitleText !== undefined && mobileTitleText.length > 0 ? (
                            <p className={mobileTitle}>{mobileTitleText}</p>
                        ) : (
                            <span className={style({flexGrow: 1})} />
                        )}
                        {mobilePrimaryAction}
                    </div>
                    <main className={main} id="main-content" tabIndex={-1}>
                        {children}
                    </main>
                </div>

                <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
                    <DialogContent closeLabel={closeLabel}>
                        <DialogHeader>
                            <DialogTitle>{mobileSidebarTitle}</DialogTitle>
                            <DialogDescription>{mobileSidebarDescription}</DialogDescription>
                        </DialogHeader>
                        <div
                            className={mobileNav}
                            onClick={(event) => {
                                if (event.target instanceof Element && event.target.closest('a') !== null) {
                                    setMobileOpen(false)
                                }
                            }}
                        >
                            {navigation}
                        </div>
                        {footer !== undefined ? <div className={sidebarFooter}>{footer}</div> : null}
                    </DialogContent>
                </Dialog>
            </div>
        </SidebarProvider>
    )
}
