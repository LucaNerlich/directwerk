'use client'

import type {CSSProperties, ReactNode} from 'react'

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
    className,
    side = 'right',
    style,
    ...props
}: {
    className?: string
    children: ReactNode
    side?: 'top' | 'right' | 'bottom' | 'left'
    showCloseButton?: boolean
    closeLabel?: string
    style?: CSSProperties
    [key: string]: unknown
}): React.JSX.Element {
    const sideClass = `dw-sheet dw-sheet-${side}`
    const combinedClassName = `${sideClass}${className ? ` ${className}` : ''}`
    const {isDismissible} = props as {isDismissible?: boolean}
    return (
        <DialogContent
            className={combinedClassName}
            closeLabel={closeLabel}
            isDismissible={isDismissible}
            showCloseButton={showCloseButton}
            style={style}
        >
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
function SheetTitle({
    children,
    className,
    ...props
}: {
    children?: ReactNode
    className?: string
    [key: string]: unknown
}): React.JSX.Element {
    return (
        <DialogTitle className={className} {...props}>
            {children}
        </DialogTitle>
    )
}
function SheetDescription({
    children,
    className,
    ...props
}: {
    children?: ReactNode
    className?: string
    [key: string]: unknown
}): React.JSX.Element {
    return (
        <DialogDescription className={className} {...props}>
            {children}
        </DialogDescription>
    )
}

export {Sheet, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription}
