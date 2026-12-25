'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent} from '@directwerk/ui/components/card'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@directwerk/ui/components/dialog'
import {Input} from '@directwerk/ui/components/input'
import SectionHeader from '@directwerk/ui/components/section-header'

import {previewSeriesPurge, purgeSeries} from '@/lib/api/podcastApi'
import type {SeriesPurgePreview} from '@directwerk/api/types'

export default function SeriesPurgeDangerZone({
    seriesId,
    slug,
    title,
    onPurged,
}: {
    seriesId: number
    slug: string
    title: string
    onPurged: () => void
}): React.JSX.Element {
    const [dialogOpen, setDialogOpen] = useState(false)
    const [preview, setPreview] = useState<SeriesPurgePreview | null>(null)
    const [typedSlug, setTypedSlug] = useState('')
    const [pending, setPending] = useState(false)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)

    const openDialog = async (): Promise<void> => {
        setPending(true)
        setErrorMessage(null)
        try {
            setPreview(await previewSeriesPurge(seriesId))
            setTypedSlug('')
            setDialogOpen(true)
        } catch (error) {
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Die Löschvorschau konnte nicht geladen werden.',
            )
        } finally {
            setPending(false)
        }
    }

    const runPurge = async (): Promise<void> => {
        setPending(true)
        setErrorMessage(null)
        try {
            await purgeSeries(seriesId, typedSlug.trim())
            setDialogOpen(false)
            onPurged()
        } catch (error) {
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Die Sendung konnte nicht endgültig gelöscht werden.',
            )
        } finally {
            setPending(false)
        }
    }

    const confirmSlug = preview?.slug ?? slug
    const tokenMatches = typedSlug.trim() === confirmSlug

    return (
        <section aria-labelledby="series-purge-heading">
            <Card className={style({borderWidth: 1, borderStyle: 'solid', borderColor: 'negative'})}>
                <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 16})}>
                    <SectionHeader
                        description="Löscht die Sendung, ihre Folgen und Mediendateien, die danach von nichts anderem mehr verwendet werden. Geteilte Dateien bleiben erhalten."
                        id="series-purge-heading"
                        title="Gefahrenzone"
                    />
                    {errorMessage !== null && !dialogOpen ? (
                        <Alert variant="destructive">
                            <AlertDescription>{errorMessage}</AlertDescription>
                        </Alert>
                    ) : null}
                    <div>
                        <Button
                            disabled={pending}
                            onClick={() => void openDialog()}
                            type="button"
                            variant="destructive"
                        >
                            Sendung endgültig löschen…
                        </Button>
                    </div>
                    <Dialog
                        onOpenChange={(nextOpen, eventDetails) => {
                            if (pending && !nextOpen) {
                                eventDetails.cancel()
                                return
                            }
                            setDialogOpen(nextOpen)
                        }}
                        open={dialogOpen}
                    >
                        <DialogContent className={style({maxWidth: {sm: 448}})} closeLabel="Schließen">
                            <DialogHeader>
                                <DialogTitle>Sendung endgültig löschen?</DialogTitle>
                                <DialogDescription>
                                    {`„${title}“ und alle zugehörigen Folgen werden unwiderruflich gelöscht.`}
                                </DialogDescription>
                            </DialogHeader>
                            {preview !== null ? (
                                <ul className={style({listStyleType: 'disc', display: 'flex', flexDirection: 'column', gap: 4, paddingStart: 20, fontSize: 'body-sm'})}>
                                    <li>{preview.episodeCount} Folgen</li>
                                    <li>
                                        {preview.assetsToDelete.length} Mediendateien werden aus dem
                                        Speicher entfernt
                                    </li>
                                    <li>
                                        {preview.assetsRetained.length} Mediendateien bleiben, weil
                                        sie noch anderswo verwendet werden
                                    </li>
                                    {preview.accessRuleCount > 0 ? (
                                        <li>
                                            {preview.accessRuleCount} Zugriffsregeln für diese
                                            Sendung entfallen
                                        </li>
                                    ) : null}
                                </ul>
                            ) : null}
                            <label className={style({display: 'grid', gap: 4, fontSize: 'body-sm', fontWeight: 'medium'})} htmlFor="purge-series-slug">
                                <span>Slug zur Bestätigung</span>
                                <Input
                                    autoComplete="off"
                                    disabled={pending}
                                    id="purge-series-slug"
                                    onChange={(event) => setTypedSlug(event.target.value)}
                                    placeholder={confirmSlug}
                                    value={typedSlug}
                                />
                            </label>
                            {errorMessage !== null ? (
                                <p className={style({fontSize: 'body-sm', color: 'negative'})} role="alert">
                                    {errorMessage}
                                </p>
                            ) : null}
                            <DialogFooter>
                                <Button
                                    disabled={pending}
                                    onClick={() => setDialogOpen(false)}
                                    type="button"
                                    variant="outline"
                                >
                                    Abbrechen
                                </Button>
                                <Button
                                    disabled={pending || !tokenMatches}
                                    onClick={() => void runPurge()}
                                    type="button"
                                    variant="destructive"
                                >
                                    {pending ? 'Wird gelöscht…' : 'Endgültig löschen'}
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                </CardContent>
            </Card>
        </section>
    )
}
