'use client'

import type {ReactNode} from 'react'

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '#components/dialog'

function Sheet({
    open,
    onOpenChange,
    children,
}: {
    open?: boolean
    onOpenChange?: (open: boolean) => void
    children: ReactNode
}): React.JSX.Element {
    return (
        <Dialog open={open} onOpenChange={(next) => onOpenChange?.(next)}>
            {children}
        </Dialog>
    )
}

function SheetContent({
    children,
    closeLabel = 'Schließen',
    showCloseButton = true,
}: {
    className?: string
    children: ReactNode
    side?: 'top' | 'right' | 'bottom' | 'left'
    showCloseButton?: boolean
    closeLabel?: string
    [key: string]: unknown
}): React.JSX.Element {
    return (
        <DialogContent closeLabel={closeLabel} showCloseButton={showCloseButton}>
            {children}
        </DialogContent>
    )
}
function SheetHeader(props: React.ComponentProps<'div'> & {[key: string]: unknown}): React.JSX.Element {
    return <DialogHeader {...props} />
}
function SheetFooter(props: React.ComponentProps<'div'>): React.JSX.Element {
    return <DialogFooter {...props} />
}
function SheetTitle({children}: {children?: ReactNode}): React.JSX.Element {
    return <DialogTitle>{children}</DialogTitle>
}
function SheetDescription({children}: {children?: ReactNode; [key: string]: unknown}): React.JSX.Element {
    return <DialogDescription>{children}</DialogDescription>
}

export {Sheet, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription}
