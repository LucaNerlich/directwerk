import {fireEvent, render, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import AdminShell from './admin-shell'

const originalMatchMedia = window.matchMedia
const originalInnerWidth = window.innerWidth

function setViewport(width: number): void {
    Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: width,
    })
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: width < 768,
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

describe('AdminShell', () => {
    it('uses English labels for the sidebar rail', () => {
        setViewport(1024)

        render(
            <AdminShell
                brand={<p>Brand</p>}
                navigation={<a href="/tenants">Tenants</a>}
            >
                <h1>Hello</h1>
            </AdminShell>,
        )

        expect(screen.getByRole('link', {name: 'Skip to content'})).toHaveAttribute(
            'href',
            '#main-content',
        )
        expect(
            screen.getByRole('button', {name: 'Collapse navigation'}),
        ).toHaveAttribute('title', 'Collapse navigation')
    })

    it('uses English labels for the mobile sheet', () => {
        setViewport(500)

        render(
            <AdminShell
                brand={<p>Brand</p>}
                navigation={<a href="/tenants">Tenants</a>}
            >
                <h1>Hello</h1>
            </AdminShell>,
        )

        fireEvent.click(screen.getByRole('button', {name: 'Open navigation'}))
        expect(screen.getByRole('dialog', {name: 'Sidebar'})).toBeInTheDocument()
        expect(screen.getByText('Displays the mobile sidebar.')).toBeInTheDocument()
        expect(screen.getByRole('button', {name: 'Close'})).toBeInTheDocument()
    })
})
