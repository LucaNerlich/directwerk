import {cleanup, render, screen} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import Header from '@/components/Header'

let pathname = '/'
const originalMatchMedia = window.matchMedia

vi.mock('next/navigation', () => ({
    usePathname: () => pathname,
    useRouter: () => ({push: vi.fn(), replace: vi.fn()}),
}))

vi.mock('next/link', () => ({
    default: ({
        children,
        href,
        ...props
    }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {href: string}) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}))

beforeEach(() => {
    pathname = '/'
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
    }))
})

afterEach(() => {
    cleanup()
    window.matchMedia = originalMatchMedia
})

describe('Header', () => {
    it('uses English labels for the sidebar rail', () => {
        render(<Header>Content</Header>)

        expect(
            screen.getByRole('button', {name: 'Collapse navigation'}),
        ).toHaveAttribute('title', 'Collapse navigation')
    })
})
