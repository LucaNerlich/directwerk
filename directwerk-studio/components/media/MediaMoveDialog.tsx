'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useEffect, useId, useState} from 'react'

import {Button} from '@directwerk/ui/components/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@directwerk/ui/components/dialog'

import SelectControl from '@/components/studio/SelectControl'
import {buildFolderTree, flattenFolderTree} from '@/lib/media/folders'
import type {MediaFolder} from '@directwerk/api/types'
import {useDictionary} from '@/components/i18n/LocaleProvider'

/** Base UI Select treats "" as "no value"; use a sentinel for library root. */
const LIBRARY_ROOT = '__library_root__'

interface MediaMoveDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    folders: MediaFolder[]
    /** Folder ids that cannot be move targets (moved folder + descendants). */
    excludeFolderIds?: Set<number>
    title: string
    description: string
    /** Preselected target (usually the current folder). */
    initialParentId?: number | null
    isSaving: boolean
    errorMessage: string | null
    onSubmit: (parentId: number | null) => void
}

/**
 * Target picker for moving assets and/or folders. Moving to the library root
 * is always available; excluded folders (the moved folder and its subtree)
 * cannot be selected.
 */
export default function MediaMoveDialog({
    open,
    onOpenChange,
    folders,
    excludeFolderIds,
    title,
    description,
    initialParentId = null,
    isSaving,
    errorMessage,
    onSubmit,
}: MediaMoveDialogProps): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.media
    const [target, setTarget] = useState(LIBRARY_ROOT)
    const targetId = useId()

    useEffect(() => {
        if (!open) {
            return
        }
        setTarget(
            initialParentId !== null && !excludeFolderIds?.has(initialParentId)
                ? String(initialParentId)
                : LIBRARY_ROOT,
        )
        // Reset only when the dialog opens; excludeFolderIds may be a new Set
        // identity on every parent re-render (e.g. submit busy state).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    const options = flattenFolderTree(buildFolderTree(folders)).filter(
        (node) => excludeFolderIds === undefined || !excludeFolderIds.has(node.folder.id),
    )

    return (
        <Dialog onOpenChange={onOpenChange} open={open}>
            <DialogContent className={style({maxWidth: {sm: 448}})} closeLabel={m.schliessen}>
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})} htmlFor={targetId}>
                    <span>{m.zielordnerLabel}</span>
                    <SelectControl
                        disabled={isSaving}
                        id={targetId}
                        onChange={(event) => setTarget(event.target.value)}
                        value={target}
                    >
                        <option value={LIBRARY_ROOT}>{m.bibliothekObersteEbene}</option>
                        {options.map((node) => (
                            <option key={node.folder.id} value={node.folder.id}>
                                {`${'— '.repeat(node.depth)}${node.folder.name}`}
                            </option>
                        ))}
                    </SelectControl>
                </label>
                {errorMessage !== null ? (
                    <p className={style({fontSize: 'body-sm', color: 'negative'})} role="alert">
                        {errorMessage}
                    </p>
                ) : null}
                <DialogFooter>
                    <Button
                        disabled={isSaving}
                        onClick={() => onOpenChange(false)}
                        type="button"
                        variant="outline"
                    >
                        {dict.common.cancel}
                    </Button>
                    <Button
                        disabled={isSaving}
                        onClick={() =>
                            onSubmit(target === LIBRARY_ROOT ? null : Number(target))
                        }
                        type="button"
                    >
                        {isSaving ? m.verschiebt : m.verschiebenAktion}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
