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

const root = style({minHeight: 'screen'})
const header = style({
    position: 'sticky',
    top: 0,
    zIndex: 40,
    borderBottomWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
    backgroundColor: 'layer-1',
})
const headerInner = style({
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    height: 64,
    maxWidth: 1152,
    marginX: 'auto',
    paddingX: {default: 16, sm: 24},
})
const brand = style({flexShrink: 0, minWidth: 0})
const nav = style({display: {default: 'none', md: 'flex'}, alignItems: 'center', gap: 4, flexGrow: 1, minWidth: 0})
const actions = style({display: {default: 'none', md: 'flex'}, alignItems: 'center', gap: 8, marginStart: 'auto', flexShrink: 0})
const mobileTrigger = style({marginStart: 'auto', display: {default: 'flex', md: 'none'}})
const mobileBody = style({display: 'flex', flexDirection: 'column', gap: 16})
const mobileNav = style({display: 'flex', flexDirection: 'column', gap: 4})
const mobileActionsStyle = style({display: 'flex', flexDirection: 'column', gap: 8, borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', paddingTop: 16})

export default function SiteShell({
    brand: brandNode,
    navigation,
    mobileNavigation,
    actions: actionNodes,
    mobileActions,
    children,
    className,
    skipLinkLabel = 'Zum Inhalt springen',
    navigationTriggerLabel = 'Menü öffnen',
    navigationLabel = 'Navigation',
    closeLabel = 'Schließen',
    navigationCloseSignal,
    navigationOpen,
    onNavigationOpenChange,
}: {
    brand: ReactNode
    navigation: ReactNode
    mobileNavigation?: ReactNode
    actions?: ReactNode
    mobileActions?: ReactNode
    children: ReactNode
    className?: string
    skipLinkLabel?: string
    navigationTriggerLabel?: string
    navigationLabel?: string
    closeLabel?: string
    navigationCloseSignal?: string
    navigationOpen?: boolean
    onNavigationOpenChange?: (open: boolean) => void
}): React.JSX.Element {
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
    const controlled = onNavigationOpenChange !== undefined
    const open = controlled ? Boolean(navigationOpen) : uncontrolledOpen
    const setOpen = controlled ? onNavigationOpenChange : setUncontrolledOpen
    const sheetActions = mobileActions ?? actionNodes
    const previousCloseSignal = useRef(navigationCloseSignal)

    useEffect(() => {
        if (previousCloseSignal.current === navigationCloseSignal) {
            return
        }
        previousCloseSignal.current = navigationCloseSignal
        setOpen(false)
    }, [navigationCloseSignal, setOpen])

    function closeOnAnchorClick(event: React.MouseEvent<HTMLElement>): void {
        const target = event.target
        if (!(target instanceof Element)) {
            return
        }
        if (target.closest('a') !== null) {
            setOpen(false)
        }
    }

    return (
        <div className={root + (className ? ` ${className}` : '')}>
            <a className="dw-skip-link" href="#main-content">
                {skipLinkLabel}
            </a>
            <header className={header}>
                <div className={headerInner}>
                    <div className={brand}>{brandNode}</div>
                    <nav className={nav}>{navigation}</nav>
                    <div className={actions}>{actionNodes}</div>
                    <div className={mobileTrigger}>
                        <Button
                            aria-label={navigationTriggerLabel}
                            fillStyle="outline"
                            onPress={() => setOpen(true)}
                            size="S"
                            variant="secondary"
                        >
                            <MenuHamburger />
                        </Button>
                    </div>
                </div>
            </header>
            <main id="main-content" tabIndex={-1}>
                {children}
            </main>
            <Dialog
                open={open}
                onOpenChange={(next) => {
                    if (next !== open) {
                        setOpen(next)
                    }
                }}
            >
                <DialogContent closeLabel={closeLabel}>
                    <div className={mobileBody} onClick={closeOnAnchorClick}>
                        <DialogHeader>
                            <DialogTitle>{brandNode}</DialogTitle>
                            <DialogDescription>{navigationLabel}</DialogDescription>
                        </DialogHeader>
                        <nav className={mobileNav}>{mobileNavigation ?? navigation}</nav>
                        {sheetActions !== undefined ? (
                            <div className={mobileActionsStyle}>{sheetActions}</div>
                        ) : null}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}
