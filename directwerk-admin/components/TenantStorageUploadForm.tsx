'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Form from 'next/form'
import {useActionState, useEffect, useRef, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'

import {
    ASSET_TYPES,
    ASSET_VISIBILITIES,
    type MediaAsset,
} from '@directwerk/api/types'

import {uploadTenantMediaAction} from '@/app/tenants/actions'
import {INITIAL_UPLOAD_MEDIA_STATE} from '@/app/tenants/actionState'
import {MAX_UPLOAD_BYTES} from '@/lib/uploadLimits'

interface TenantStorageUploadFormProps {
    tenantId: string
    onUploaded?: (asset?: MediaAsset) => void
}

export default function TenantStorageUploadForm({
    tenantId,
    onUploaded,
}: TenantStorageUploadFormProps) {
    const [fileSize, setFileSize] = useState<number | null>(null)
    const oversize = fileSize !== null && fileSize > MAX_UPLOAD_BYTES
    const [state, formAction, isPending] = useActionState(
        uploadTenantMediaAction.bind(null, tenantId),
        INITIAL_UPLOAD_MEDIA_STATE
    )

    // Notify the parent once per completed action result (never on mount).
    const handledState = useRef(state)
    useEffect(() => {
        if (state === handledState.current) {
            return
        }
        handledState.current = state
        if (state.error === null && state.asset !== null) {
            onUploaded?.(state.asset)
        }
    }, [state, onUploaded])

    return (
        <Card aria-labelledby="tenant-storage-upload-heading" role="region">
            <CardHeader>
            <CardTitle id="tenant-storage-upload-heading">Upload (test flow)</CardTitle>
            <CardDescription>
                Platform admin only. The admin API proxies the file to object
                storage (Bunny S3 has no browser CORS on the storage endpoint).
                Max 10&nbsp;MB for this test form.
            </CardDescription>
            </CardHeader>
            <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 16})}>

            <Form action={formAction} className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)'}})}>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="storage-upload-file">File</Label>
                    <Input
                        accept="image/*,audio/*,video/*,.pdf,.txt"
                        disabled={isPending}
                        id="storage-upload-file"
                        name="file"
                        onChange={(event) => setFileSize(event.target.files?.[0]?.size ?? null)}
                        required
                        type="file"
                    />
                    {oversize ? (
                        <p className={style({fontSize: 'body-sm', color: 'negative'})} role="alert">
                            The file is larger than 10 MB.
                        </p>
                    ) : null}
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="storage-upload-type">Type</Label>
                    <select className="dw-select"  defaultValue="" disabled={isPending} id="storage-upload-type" name="assetType">
                        <option value="">Infer from MIME</option>
                        {ASSET_TYPES.map((typeOption) => (
                            <option key={typeOption} value={typeOption}>
                                {typeOption}
                            </option>
                        ))}
                    </select>
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="storage-upload-visibility">Visibility</Label>
                    <select className="dw-select"
                        
                        defaultValue="PUBLIC"
                        disabled={isPending}
                        id="storage-upload-visibility"
                        name="visibility"
                    >
                        {ASSET_VISIBILITIES.map((visibilityOption) => (
                            <option key={visibilityOption} value={visibilityOption}>
                                {visibilityOption}
                            </option>
                        ))}
                    </select>
                </div>
                <Button className={style({alignSelf: 'end'})} disabled={isPending || oversize} type="submit">
                    {isPending ? 'Uploading…' : 'Upload'}
                </Button>
            </Form>

            {state.error ? <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert> : null}
            {state.success ? <p aria-live="polite" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{state.success}</p> : null}
            </CardContent>
        </Card>
    )
}
