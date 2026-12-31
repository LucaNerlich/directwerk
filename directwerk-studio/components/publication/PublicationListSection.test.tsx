import {screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {describe, expect, it, vi} from 'vitest'

import PublicationListSection from './PublicationListSection'

interface CoverTestItem {
    id: number
    slug: string
    title: string
    status: 'PUBLISHED'
    availableActions: ['UNPUBLISH', 'DELETE']
    publishedAt: null
    coverImageUrl?: string | null
}

const baseItem: Omit<CoverTestItem, 'id' | 'coverImageUrl'> = {
    slug: 'folge-1',
    title: 'Folge 1',
    status: 'PUBLISHED',
    availableActions: ['UNPUBLISH', 'DELETE'],
    publishedAt: null,
}

function renderSection(
    viewMode: 'grid' | 'list',
    items: CoverTestItem[],
    onSearchChange?: (query: string) => void,
) {
    return renderWithLocale(
        <PublicationListSection
            busyItemId={null}
            contentLabelPlural="Folgen"
            editorBasePath="/podcast/episodes"
            isBulkBusy={false}
            items={items}
            publishableCount={0}
            selectedIds={new Set<number>()}
            unpublishableCount={0}
            viewMode={viewMode}
            onBulkPublish={vi.fn()}
            onBulkUnpublish={vi.fn()}
            onPublish={vi.fn()}
            onSearchChange={onSearchChange}
            onToggleSelection={vi.fn()}
            onUnpublish={vi.fn()}
            onViewModeChange={vi.fn()}
        />,
    )
}

describe('PublicationListSection covers', () => {
    it.each(['grid', 'list'] as const)(
        'shows the cover image in %s view when the URL is present',
        (viewMode) => {
            renderSection(viewMode, [
                {...baseItem, id: 1, coverImageUrl: 'https://cdn.test/covers/ep-1.jpg'},
                {...baseItem, id: 2, title: 'Folge 2', coverImageUrl: null},
            ])

            const images = screen.getAllByRole('img')
            expect(images).toHaveLength(1)
            expect(images[0]).toHaveAttribute('alt', 'Titelbild: Folge 1')
            expect(images[0]).toHaveAttribute('loading', 'lazy')
            expect(images[0]).toHaveAttribute(
                'src',
                'https://cdn.test/covers/ep-1.jpg',
            )
        },
    )

    it('renders no image when no item has a cover URL', () => {
        renderSection('grid', [{...baseItem, id: 1}])

        expect(screen.queryByRole('img')).not.toBeInTheDocument()
    })

    it('reports search input changes and resets to the caller', async () => {
        const onSearchChange = vi.fn()
        renderSection(
            'list',
            [{...baseItem, id: 1}, {...baseItem, id: 2, title: 'Folge 2'}],
            onSearchChange,
        )

        const input = screen.getByRole('searchbox', {name: 'Folgen durchsuchen'})
        await userEvent.type(input, 'Folge 2')
        expect(onSearchChange).toHaveBeenLastCalledWith('Folge 2')

        await userEvent.click(
            screen.getByRole('button', {name: 'Suche zurücksetzen'}),
        )
        expect(onSearchChange).toHaveBeenLastCalledWith('')
    })
})

describe('PublicationListSection select-all', () => {
    const published = {
        id: 1,
        slug: 'folge-1',
        title: 'Alpha Folge',
        status: 'PUBLISHED' as const,
        availableActions: ['UNPUBLISH' as const],
        publishedAt: null,
    }
    const scheduled = {
        ...published,
        id: 2,
        slug: 'folge-2',
        title: 'Beta Folge',
        status: 'SCHEDULED' as const,
    }
    const blockedDraft = {
        ...published,
        id: 3,
        slug: 'folge-3',
        title: 'Gamma Folge',
        status: 'DRAFT' as const,
    }

    function renderSelection(selectedIds: number[], onToggleSelection = vi.fn()) {
        renderWithLocale(
            <PublicationListSection
                busyItemId={null}
                contentLabelPlural="Folgen"
                editorBasePath="/podcast/episodes"
                isBulkBusy={false}
                items={[published, scheduled, blockedDraft]}
                publishBlockedReason={(item) =>
                    item.id === blockedDraft.id ? 'Audio fehlt' : null
                }
                publishableCount={0}
                selectedIds={new Set(selectedIds)}
                unpublishableCount={0}
                viewMode="list"
                onBulkPublish={vi.fn()}
                onBulkUnpublish={vi.fn()}
                onPublish={vi.fn()}
                onToggleSelection={onToggleSelection}
                onUnpublish={vi.fn()}
                onViewModeChange={vi.fn()}
            />,
        )
        return onToggleSelection
    }

    it('selects status-eligible rows, including publish-blocked drafts', async () => {
        const onToggleSelection = renderSelection([])

        await userEvent.click(screen.getByRole('checkbox', {name: 'Alle Folgen auswählen'}))

        expect(onToggleSelection).toHaveBeenCalledTimes(2)
        expect(onToggleSelection).toHaveBeenCalledWith(published.id)
        expect(onToggleSelection).toHaveBeenCalledWith(blockedDraft.id)
        expect(onToggleSelection).not.toHaveBeenCalledWith(scheduled.id)
    })

    it('deselects rows hidden by a new query', async () => {
        const onToggleSelection = renderSelection([published.id, scheduled.id])

        await userEvent.type(
            screen.getByRole('searchbox', {name: 'Folgen durchsuchen'}),
            'Alpha',
        )

        await waitFor(() =>
            expect(onToggleSelection).toHaveBeenCalledWith(scheduled.id),
        )
        expect(onToggleSelection).not.toHaveBeenCalledWith(published.id)
    })
})

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))
