import {act} from 'react'
import {hydrateRoot} from 'react-dom/client'
import {renderToString} from 'react-dom/server'

import {render, screen} from '@testing-library/react'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import {ThemeProvider, useTheme} from './theme-provider'

const STORAGE_KEY = 'dw.test.theme'

function ThemeProbe(): React.JSX.Element {
    const {theme, resolvedTheme, setTheme} = useTheme()
    return (
        <div>
            <span data-testid="theme">{theme}</span>
            <span data-testid="resolved">{resolvedTheme}</span>
            <button type="button" onClick={() => setTheme('dark')}>
                dark
            </button>
            <button type="button" onClick={() => setTheme('light')}>
                light
            </button>
            <button type="button" onClick={() => setTheme('system')}>
                system
            </button>
        </div>
    )
}

describe('ThemeProvider', () => {
    beforeEach(() => {
        window.localStorage.clear()
        document.documentElement.classList.remove('light', 'dark')
    })

    it('applies a stored theme after mount and persists toggles', async () => {
        window.localStorage.setItem(STORAGE_KEY, 'dark')

        render(
            <ThemeProvider storageKey={STORAGE_KEY}>
                <ThemeProbe />
            </ThemeProvider>,
        )

        expect(await screen.findByTestId('theme')).toHaveTextContent('dark')
        expect(screen.getByTestId('resolved')).toHaveTextContent('dark')
        expect(document.documentElement.classList.contains('dark')).toBe(true)

        screen.getByRole('button', {name: 'light'}).click()
        expect(await screen.findByTestId('theme')).toHaveTextContent('light')
        expect(document.documentElement.classList.contains('light')).toBe(true)
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe('light')
    })

    it('hydrates on a dark-preference OS without a mismatch', async () => {
        const container = document.createElement('div')
        container.innerHTML = renderToString(
            <ThemeProvider storageKey={STORAGE_KEY}>
                <ThemeProbe />
            </ThemeProvider>,
        )
        document.body.appendChild(container)

        const originalMatchMedia = window.matchMedia
        window.matchMedia = ((query: string) => ({
            matches: query.includes('prefers-color-scheme: dark'),
            media: query,
            onchange: null,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            addListener: () => undefined,
            removeListener: () => undefined,
            dispatchEvent: () => false,
        })) as typeof window.matchMedia

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const recoverableErrors: unknown[] = []
        const actEnvironment = globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean}
        const previousActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT
        actEnvironment.IS_REACT_ACT_ENVIRONMENT = true
        let root: ReturnType<typeof hydrateRoot> | undefined
        try {
            await act(async () => {
                root = hydrateRoot(
                    container,
                    <ThemeProvider storageKey={STORAGE_KEY}>
                        <ThemeProbe />
                    </ThemeProvider>,
                    {
                        onRecoverableError: (error) => {
                            recoverableErrors.push(error)
                        },
                    },
                )
            })

            expect(recoverableErrors).toEqual([])
            expect(errorSpy).not.toHaveBeenCalled()
            expect(screen.getByTestId('resolved')).toHaveTextContent('dark')
            expect(document.documentElement.classList.contains('dark')).toBe(true)
        } finally {
            await act(async () => root?.unmount())
            errorSpy.mockRestore()
            if (previousActEnvironment === undefined) {
                delete actEnvironment.IS_REACT_ACT_ENVIRONMENT
            } else {
                actEnvironment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment
            }
            window.matchMedia = originalMatchMedia
            container.remove()
        }
    })
})

describe('ThemeProvider initial snapshot', () => {
    it('starts light even when the system prefers dark, then applies the preference', async () => {
        window.localStorage.clear()
        vi.stubGlobal('matchMedia', vi.fn().mockImplementation((query: string) => ({
            matches: query.includes('dark'),
            media: query,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
        })))

        let firstRender: string | null = null
        function Probe(): React.JSX.Element {
            const {resolvedTheme} = useTheme()
            firstRender ??= resolvedTheme
            return <span data-testid="resolved">{resolvedTheme}</span>
        }

        render(
            <ThemeProvider storageKey={STORAGE_KEY}>
                <Probe />
            </ThemeProvider>,
        )

        expect(firstRender).toBe('light')
        expect(await screen.findByTestId('resolved')).toHaveTextContent('dark')
        vi.unstubAllGlobals()
    })
})
