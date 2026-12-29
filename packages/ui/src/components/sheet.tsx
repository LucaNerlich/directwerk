'use client'

import type {ComponentProps} from 'react'

import {DialogContent} from '#components/dialog'

export {
    Dialog as Sheet,
    DialogDescription as SheetDescription,
    DialogFooter as SheetFooter,
    DialogHeader as SheetHeader,
    DialogTitle as SheetTitle,
} from '#components/dialog'

export function SheetContent({
    className,
    closeLabel = 'Schließen',
    ...props
}: ComponentProps<typeof DialogContent>): React.JSX.Element {
    return (
        <DialogContent
            className={`dw-sheet dw-sheet-right${className ? ` ${className}` : ''}`}
            closeLabel={closeLabel}
            {...props}
        />
    )
}
