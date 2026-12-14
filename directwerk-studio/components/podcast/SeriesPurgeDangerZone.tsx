'use client'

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
            <Card className="border-destructive/40">
                <CardContent className="flex flex-col gap-3 pt-(--card-spacing)">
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
                        <DialogContent className="sm:max-w-md" closeLabel="Schließen">
                            <DialogHeader>
                                <DialogTitle>Sendung endgültig löschen?</DialogTitle>
                                <DialogDescription>
                                    {`„${title}“ und alle zugehörigen Folgen werden unwiderruflich gelöscht.`}
                                </DialogDescription>
                            </DialogHeader>
                            {preview !== null ? (
                                <ul className="list-disc space-y-1 pl-5 text-sm">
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
                            <label className="grid gap-1.5 text-sm font-medium" htmlFor="purge-series-slug">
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
                                <p className="text-sm text-destructive" role="alert">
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
