'use client'

import type {ReactNode} from 'react'

import {Button} from '#components/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '#components/dialog'

export default function ConfirmDialog({
    open,
    onOpenChange,
    title,
    description,
    confirmLabel,
    cancelLabel,
    pendingLabel,
    onConfirm,
    destructive = false,
    pending = false,
    closeLabel = 'Schließen',
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
    title: ReactNode
    description?: ReactNode
    confirmLabel: string
    cancelLabel: string
    pendingLabel?: string
    onConfirm: () => void
    destructive?: boolean
    pending?: boolean
    closeLabel?: string
}): React.JSX.Element {
    return (
        <Dialog
            onOpenChange={(nextOpen, details) => {
                if (pending && !nextOpen) {
                    details.cancel()
                    return
                }
                onOpenChange(nextOpen)
            }}
            open={open}
        >
            <DialogContent closeLabel={closeLabel}>
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    {description !== undefined ? (
                        <DialogDescription>{description}</DialogDescription>
                    ) : null}
                </DialogHeader>
                <DialogFooter>
                    <Button
                        disabled={pending}
                        onClick={() => onOpenChange(false)}
                        type="button"
                        variant="outline"
                    >
                        {cancelLabel}
                    </Button>
                    <Button
                        disabled={pending}
                        onClick={onConfirm}
                        type="button"
                        variant={destructive ? 'destructive' : 'default'}
                    >
                        {pending && pendingLabel !== undefined ? pendingLabel : confirmLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
