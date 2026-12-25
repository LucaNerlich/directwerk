import {cleanup, screen, waitFor, within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {afterEach, describe, expect, it, vi} from 'vitest'

import {renderWithLocale} from '@/lib/i18n/testUtils'
import type {MediaAsset, MediaFolder} from '@directwerk/api/types'

const listAllMediaMock = vi.fn()
const listMediaFoldersMock = vi.fn()

vi.mock('@/lib/api/listAllMedia', () => ({
    listAllMedia: (...args: unknown[]) => listAllMediaMock(...args),
}))

vi.mock('@/lib/api/mediaApi', () => ({
    listMediaFolders: (...args: unknown[]) => listMediaFoldersMock(...args),
}))

import MediaLibraryPicker from '@/components/media/MediaLibraryPicker'

function asset(overrides: Partial<MediaAsset> & {id: number; title?: string}): MediaAsset {
    return {
        assetType: 'IMAGE',
        status: 'READY',
        visibility: 'PUBLIC',
        cdnUrl: 'https://cdn.example.test/a.jpg',
        originalFilename: overrides.originalFilename ?? overrides.title ?? `asset-${overrides.id}.jpg`,
        folderId: null,
        ...overrides,
    } as MediaAsset
}

function folder(overrides: Partial<MediaFolder> & {id: number; name: string}): MediaFolder {
    return {
        parentId: null,
        createdBy: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        assetCount: 0,
        ...overrides,
    }
}

async function openPicker(label: string): Promise<HTMLElement> {
    const trigger = await screen.findByRole('button', {name: new RegExp(label)})
    await userEvent.click(trigger)
    return screen.findByRole('listbox')
}

function offeredIds(listbox: HTMLElement): string[] {
    return within(listbox)
        .getAllByRole('option')
        .map((option) => option.textContent?.trim() ?? '')
}

afterEach(() => {
    cleanup()
    listAllMediaMock.mockReset()
    listMediaFoldersMock.mockReset()
})

describe('media library picker visibility (#553)', () => {
    it('cannot offer a PRIVATE image to a public cover field', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, title: 'Public cover', originalFilename: 'public-cover.jpg'}),
            asset({
                id: 2,
                title: 'Private cover',
                originalFilename: 'private-cover.jpg',
                visibility: 'PRIVATE',
                cdnUrl: null as never,
            }),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        const listbox = await openPicker('Titelbild aus Mediathek')
        expect(offeredIds(listbox)).toEqual(['public-cover.jpg'])
        expect(within(listbox).queryByText('private-cover.jpg')).not.toBeInTheDocument()
    })

    it('still lists private files for non-public fields', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({
                id: 2,
                title: 'Private audio',
                assetType: 'AUDIO',
                visibility: 'PRIVATE',
                originalFilename: 'private-audio.mp3',
            }),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="AUDIO"
                label="Audio aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                selectedId={null}
            />,
        )

        const listbox = await openPicker('Audio aus Mediathek')
        expect(offeredIds(listbox)).toEqual(['private-audio.mp3'])
    })
})

describe('media library picker load failure (#1583)', () => {
    it('closes the panel and shows the error with retry when loading fails', async () => {
        listAllMediaMock.mockRejectedValue(new Error('Serverfehler'))
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        await userEvent.click(trigger)

        expect(await screen.findByRole('alert')).toHaveTextContent('Serverfehler')
        expect(screen.getByRole('button', {name: 'Erneut versuchen'})).toBeInTheDocument()
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
        expect(screen.queryByText('Für diesen Filter gibt es keine Treffer.')).not.toBeInTheDocument()
    })

    it('restores focus to the trigger when a failed load closes the panel after retry', async () => {
        listAllMediaMock.mockRejectedValue(new Error('Serverfehler'))
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        await userEvent.click(trigger)
        expect(await screen.findByRole('alert')).toHaveTextContent('Serverfehler')

        await userEvent.click(screen.getByRole('button', {name: 'Erneut versuchen'}))
        expect(await screen.findByRole('alert')).toHaveTextContent('Serverfehler')

        expect(trigger).toHaveFocus()
    })
})

describe('media library picker disabled state', () => {
    it('closes the open panel and blocks selection when disabled becomes true', async () => {
        const onSelect = vi.fn()
        const onAuthRequired = () => {}
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'first.jpg', folderId: null}),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        const view = renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={onAuthRequired}
                onSelect={onSelect}
                requirePublic
                selectedId={null}
            />,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        await openPicker('Titelbild aus Mediathek')
        expect(screen.getByRole('option', {name: 'first.jpg'})).toBeEnabled()

        view.rerender(
            <MediaLibraryPicker
                assetType="IMAGE"
                disabled
                label="Titelbild aus Mediathek"
                onAuthRequired={onAuthRequired}
                onSelect={onSelect}
                requirePublic
                selectedId={null}
            />,
        )

        await waitFor(() =>
            expect(screen.queryByRole('listbox')).not.toBeInTheDocument(),
        )
        expect(trigger).toBeDisabled()
        expect(onSelect).not.toHaveBeenCalled()
    })

    it('disables the retry button when disabled after a load failure', async () => {
        const onAuthRequired = () => {}
        listAllMediaMock.mockRejectedValue(new Error('Serverfehler'))
        listMediaFoldersMock.mockResolvedValue([])

        const view = renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={onAuthRequired}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        await userEvent.click(
            await screen.findByRole('button', {name: 'Titelbild aus Mediathek'}),
        )
        expect(await screen.findByRole('alert')).toHaveTextContent('Serverfehler')

        view.rerender(
            <MediaLibraryPicker
                assetType="IMAGE"
                disabled
                label="Titelbild aus Mediathek"
                onAuthRequired={onAuthRequired}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        expect(screen.getByRole('button', {name: 'Erneut versuchen'})).toBeDisabled()
    })
})

describe('media library picker open-gated load (#889)', () => {
    it('does not fetch until the dropdown opens', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'cover.jpg', folderId: null}),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        expect(trigger).toBeEnabled()
        // Closed trigger must not claim an empty catalog before the first open-gated load.
        expect(trigger).toHaveTextContent('Aus Mediathek wählen…')
        expect(listAllMediaMock).not.toHaveBeenCalled()

        const listbox = await openPicker('Titelbild aus Mediathek')
        expect(listAllMediaMock).toHaveBeenCalledTimes(1)
        expect(listAllMediaMock).toHaveBeenCalledWith({assetType: 'IMAGE'})
        expect(offeredIds(listbox)).toEqual(['cover.jpg'])
    })
})

describe('media library picker paging (#885)', () => {
    it('offers assets returned across the shared page walk', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'page1-cover.jpg', folderId: null}),
            asset({id: 101, originalFilename: 'page2-cover.jpg', folderId: null}),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        const listbox = await openPicker('Titelbild aus Mediathek')
        expect(offeredIds(listbox)).toEqual(['page1-cover.jpg', 'page2-cover.jpg'])
        expect(listAllMediaMock).toHaveBeenCalledWith({assetType: 'IMAGE'})
    })
})

describe('media library picker groups + search (#825)', () => {
    it('groups READY assets by folder and shows the current selection on the trigger', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'root-cover.jpg', folderId: null}),
            asset({id: 2, originalFilename: 'interview-cover.jpg', folderId: 11}),
            asset({id: 3, originalFilename: 'pending.jpg', status: 'PENDING', folderId: 11}),
        ])
        listMediaFoldersMock.mockResolvedValue([folder({id: 11, name: 'Interviews'})])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={2}
            />,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        // Selected filename resolves after open-gated catalog load (#889).
        expect(trigger).toHaveTextContent('Asset 2')

        const listbox = await openPicker('Titelbild aus Mediathek')
        expect(within(listbox).getByText('Bibliothek (oberste Ebene)')).toBeInTheDocument()
        expect(within(listbox).getByText('Interviews')).toBeInTheDocument()
        expect(offeredIds(listbox)).toEqual(['root-cover.jpg', 'interview-cover.jpg'])
        expect(within(listbox).queryByText('pending.jpg')).not.toBeInTheDocument()
        expect(trigger).toHaveTextContent('interview-cover.jpg')
    })

    it('filters options by filename substring', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'cover-a.jpg', folderId: null}),
            asset({id: 2, originalFilename: 'jingle.mp3', assetType: 'AUDIO', folderId: null}),
            asset({id: 3, originalFilename: 'cover-b.png', folderId: 11}),
        ])
        listMediaFoldersMock.mockResolvedValue([folder({id: 11, name: 'Covers'})])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        const listbox = await openPicker('Titelbild aus Mediathek')
        expect(offeredIds(listbox)).toEqual(['cover-a.jpg', 'cover-b.png'])

        await userEvent.type(screen.getByPlaceholderText('Dateiname suchen…'), 'cover-b')

        await waitFor(() => {
            expect(offeredIds(listbox)).toEqual(['cover-b.png'])
        })
        expect(within(listbox).queryByText('cover-a.jpg')).not.toBeInTheDocument()
        expect(within(listbox).getByText('Covers')).toBeInTheDocument()
    })

    it('selects an asset and closes the panel', async () => {
        const onSelect = vi.fn()
        listAllMediaMock.mockResolvedValue([
            asset({id: 9, originalFilename: 'pick-me.jpg', folderId: null}),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={onSelect}
                requirePublic
                selectedId={null}
            />,
        )

        await openPicker('Titelbild aus Mediathek')
        await userEvent.click(screen.getByRole('option', {name: 'pick-me.jpg'}))

        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({id: 9}))
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    it('navigates options with arrow keys and restores focus to the trigger after select', async () => {
        const onSelect = vi.fn()
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'first.jpg', folderId: null}),
            asset({id: 2, originalFilename: 'second.jpg', folderId: null}),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={onSelect}
                requirePublic
                selectedId={null}
            />,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        await openPicker('Titelbild aus Mediathek')

        await userEvent.keyboard('{ArrowDown}')
        expect(screen.getByRole('option', {name: 'first.jpg'})).toHaveFocus()
        await userEvent.keyboard('{ArrowDown}')
        expect(screen.getByRole('option', {name: 'second.jpg'})).toHaveFocus()
        await userEvent.keyboard('{ArrowUp}')
        expect(screen.getByRole('option', {name: 'first.jpg'})).toHaveFocus()

        await userEvent.keyboard('{Enter}')
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({id: 1}))
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
        expect(trigger).toHaveFocus()
    })

    it('restores focus to the trigger on Escape', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'first.jpg', folderId: null}),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        await openPicker('Titelbild aus Mediathek')
        await userEvent.keyboard('{ArrowDown}')
        await userEvent.keyboard('{Escape}')

        expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
        expect(trigger).toHaveFocus()
    })

    it('restores focus to the trigger on Escape when the catalog is empty', async () => {
        listAllMediaMock.mockResolvedValue([])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        await userEvent.click(trigger)
        expect(await screen.findByText('Für diesen Filter gibt es keine Treffer.')).toBeInTheDocument()
        expect(trigger).toBeEnabled()

        await userEvent.keyboard('{Escape}')

        expect(screen.queryByPlaceholderText('Dateiname suchen…')).not.toBeInTheDocument()
        expect(trigger).toHaveFocus()
    })

    it('restores focus to the trigger on outside click', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'first.jpg', folderId: null}),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <MediaLibraryPicker
                assetType="IMAGE"
                label="Titelbild aus Mediathek"
                onAuthRequired={() => {}}
                onSelect={() => {}}
                requirePublic
                selectedId={null}
            />,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        await openPicker('Titelbild aus Mediathek')
        expect(screen.getByPlaceholderText('Dateiname suchen…')).toHaveFocus()

        await userEvent.click(document.body)

        expect(screen.queryByPlaceholderText('Dateiname suchen…')).not.toBeInTheDocument()
        expect(trigger).toHaveFocus()
    })

    it('does not steal focus from another interactive control on outside click', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'first.jpg', folderId: null}),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        renderWithLocale(
            <>
                <MediaLibraryPicker
                    assetType="IMAGE"
                    label="Titelbild aus Mediathek"
                    onAuthRequired={() => {}}
                    onSelect={() => {}}
                    requirePublic
                    selectedId={null}
                />
                <button type="button">Andere Aktion</button>
            </>,
        )

        const trigger = await screen.findByRole('button', {name: 'Titelbild aus Mediathek'})
        await openPicker('Titelbild aus Mediathek')
        const other = screen.getByRole('button', {name: 'Andere Aktion'})

        await userEvent.click(other)

        expect(screen.queryByPlaceholderText('Dateiname suchen…')).not.toBeInTheDocument()
        expect(other).toHaveFocus()
        expect(trigger).not.toHaveFocus()
    })

    it('portals the open panel outside a clipping Card ancestor', async () => {
        listAllMediaMock.mockResolvedValue([
            asset({id: 1, originalFilename: 'cover.jpg', folderId: null}),
        ])
        listMediaFoldersMock.mockResolvedValue([])

        const {Card, CardContent} = await import('@directwerk/ui/components/card')

        renderWithLocale(
            <Card>
                <CardContent className="pt-(--card-spacing)">
                    <MediaLibraryPicker
                        assetType="IMAGE"
                        label="Titelbild aus Mediathek"
                        onAuthRequired={() => {}}
                        onSelect={() => {}}
                        requirePublic
                        selectedId={null}
                    />
                </CardContent>
            </Card>,
        )

        const listbox = await openPicker('Titelbild aus Mediathek')
        expect(listbox.closest('[data-slot="card"]')).toBeNull()
        expect(document.body.contains(listbox)).toBe(true)
        expect(offeredIds(listbox)).toEqual(['cover.jpg'])
    })
})
