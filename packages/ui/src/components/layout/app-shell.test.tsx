import {fireEvent, render, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import AppShell from './app-shell'

const originalMatchMedia = window.matchMedia
const originalInnerWidth = window.innerWidth

function mockMobileViewport(): void {
    Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: 500,
    })
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
    }))
}

afterEach(() => {
    window.matchMedia = originalMatchMedia
    Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: originalInnerWidth,
    })
})

describe('AppShell mobile sidebar', () => {
    it('uses German labels for the mobile sheet with the default locale', () => {
        mockMobileViewport()

        render(
            <AppShell
                brand={<p>Marke</p>}
                navigation={<a href="/inhalte">Inhalte</a>}
            >
                <h1>Hallo</h1>
            </AppShell>,
        )

        fireEvent.click(screen.getByRole('button', {name: 'Navigation öffnen'}))
        expect(
            screen.getByRole('dialog', {name: 'Seitenleiste'}),
        ).toBeInTheDocument()
        expect(
            screen.getByText('Zeigt die mobile Seitenleiste.'),
        ).toBeInTheDocument()
        expect(
            screen.getByRole('button', {name: 'Schließen'}),
        ).toBeInTheDocument()
    })

    it('uses localized labels passed by the host app', () => {
        mockMobileViewport()

        render(
            <AppShell
                brand={<p>Brand</p>}
                closeLabel="Close"
                mobileSidebarDescription="Displays the mobile sidebar."
                mobileSidebarTitle="Sidebar"
                navigation={<a href="/content">Content</a>}
                navigationTriggerLabel="Open navigation"
            >
                <h1>Hello</h1>
            </AppShell>,
        )

        fireEvent.click(screen.getByRole('button', {name: 'Open navigation'}))
        expect(
            screen.getByRole('dialog', {name: 'Sidebar'}),
        ).toBeInTheDocument()
        expect(
            screen.getByText('Displays the mobile sidebar.'),
        ).toBeInTheDocument()
        expect(screen.getByRole('button', {name: 'Close'})).toBeInTheDocument()
    })

    it('closes the mobile navigation when the close signal changes', () => {
        mockMobileViewport()

        const {rerender} = render(
            <AppShell
                brand={<p>Brand</p>}
                navigation={<a href="/content">Content</a>}
                navigationCloseSignal="/content"
            >
                <h1>Hello</h1>
            </AppShell>,
        )

        fireEvent.click(screen.getByRole('button', {name: 'Navigation öffnen'}))
        expect(screen.getByRole('dialog', {name: 'Seitenleiste'})).toBeInTheDocument()

        rerender(
            <AppShell
                brand={<p>Brand</p>}
                navigation={<a href="/next">Next</a>}
                navigationCloseSignal="/next"
            >
                <h1>Next</h1>
            </AppShell>,
        )
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
})
