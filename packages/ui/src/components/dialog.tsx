'use client'

import {Button as S2Button} from '@react-spectrum/s2/Button'
import {CustomDialog} from '@react-spectrum/s2/CustomDialog'
import {DialogTrigger, Heading} from '@react-spectrum/s2/Dialog'
import Close from '@react-spectrum/s2/icons/Close'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import type {CSSProperties, ReactNode} from 'react'

const contentStack = style({display: 'flex', flexDirection: 'column', gap: 16})
const header = style({display: 'flex', flexDirection: 'column', gap: 8})
const footer = style({
    display: 'flex',
    flexDirection: {default: 'column-reverse', sm: 'row'},
    justifyContent: 'end',
    gap: 8,
    paddingTop: 16,
    borderTopWidth: 1,
    borderStyle: 'solid',
    borderColor: 'gray-200',
})
const closeBtn = style({position: 'absolute', top: 12, insetEnd: 12})
const titleStyle = style({font: 'title-xl', marginY: 0})
const descriptionStyle = style({font: 'body-sm', color: 'neutral-subdued', margin: 0})

export type DialogChangeDetails = {cancel: () => void}

function Dialog({
    open,
    onOpenChange,
    children,
}: {
    open?: boolean
    onOpenChange?: (open: boolean, details: DialogChangeDetails) => void
    children: ReactNode
}): React.JSX.Element {
    return (
        <DialogTrigger
            isOpen={open}
            onOpenChange={(next) =>
                onOpenChange?.(next, {
                    cancel: () => undefined,
                })
            }
        >
            {children}
        </DialogTrigger>
    )
}

function DialogContent({
    className,
    children,
    showCloseButton = true,
    closeLabel = 'Close',
    isDismissible = true,
    style: inlineStyle,
}: {
    className?: string
    children: ReactNode
    showCloseButton?: boolean
    closeLabel?: string
    isDismissible?: boolean
    style?: CSSProperties
}): React.JSX.Element {
    return (
        <CustomDialog
            isDismissible={isDismissible}
            isKeyboardDismissDisabled={!showCloseButton}
            UNSAFE_className={className}
            UNSAFE_style={inlineStyle}
            padding="default"
            size="M"
        >
            {({close}: {close: () => void}) => (
                <div className={contentStack}>
                    {showCloseButton ? (
                        <S2Button
                            aria-label={closeLabel}
                            fillStyle="outline"
                            onPress={close}
                            size="S"
                            styles={closeBtn}
                            variant="secondary"
                        >
                            <Close />
                        </S2Button>
                    ) : null}
                    {children}
                </div>
            )}
        </CustomDialog>
    )
}

function DialogHeader({className, ...props}: React.ComponentProps<'div'>): React.JSX.Element {
    return <div className={header + (className ? ` ${className}` : '')} {...props} />
}

function DialogFooter({className, children, ...props}: React.ComponentProps<'div'>): React.JSX.Element {
    return (
        <div className={footer + (className ? ` ${className}` : '')} {...props}>
            {children}
        </div>
    )
}

function DialogTitle({
    children,
    className,
    ...props
}: {
    className?: string
    children?: ReactNode
    [key: string]: unknown
}): React.JSX.Element {
    return (
        <Heading
            slot="title"
            styles={titleStyle}
            UNSAFE_className={className}
            {...(props as Record<string, unknown>)}
        >
            {children}
        </Heading>
    )
}

function DialogDescription({
    children,
    className,
    ...props
}: {
    className?: string
    children?: ReactNode
    [key: string]: unknown
}): React.JSX.Element {
    return (
        <p className={descriptionStyle + (className ? ` ${className}` : '')} {...(props as Record<string, unknown>)}>
            {children}
        </p>
    )
}

export {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
}
