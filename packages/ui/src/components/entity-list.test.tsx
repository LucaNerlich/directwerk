import {render, screen} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import {EntityListToolbar} from './entity-list-toolbar'
import {EntityListView} from './entity-list-view'

describe('entity list components', () => {
    it('keeps numeric selection callbacks type-safe and uses explicit selection labels', () => {
        const onToggleSelection = vi.fn<(id: number) => void>()

        render(
            <EntityListView<number>
                items={[
                    {
                        id: 7,
                        title: <span>Rendered title</span>,
                        selectionLabel: 'Media file',
                    },
                ]}
                onToggleSelection={onToggleSelection}
                selectable
                selectedIds={new Set([7])}
                viewMode="grid"
            />,
        )

        const checkbox = screen.getByRole('checkbox', {
            name: '„Media file“ auswählen',
        })
        expect(checkbox).toBeChecked()
        const card = checkbox.closest('[data-slot="card"]')
        expect(card).toHaveAttribute('data-dw-surface', 'panel')
    })

    it('marks entity title links with the shared link affordance', () => {
        render(
            <EntityListView
                items={[{id: 1, title: 'Episode', href: '/episodes/1'}]}
                viewMode="list"
            />,
        )

        expect(screen.getByRole('link', {name: 'Episode'})).toHaveClass('dw-link')
    })

    it('marks a partial select-all state as indeterminate', () => {
        render(
            <EntityListToolbar
                allSelected={false}
                onToggleSelectAll={vi.fn()}
                selectAllLabel="Alle Medien auswählen"
                selectedCount={1}
                showViewToggle={false}
            />,
        )

        expect(
            screen.getByRole('checkbox', {name: 'Alle Medien auswählen'}),
        ).toBePartiallyChecked()
    })
})
