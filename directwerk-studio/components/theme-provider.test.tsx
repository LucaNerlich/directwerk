import {act} from 'react'
import {hydrateRoot} from 'react-dom/client'
import {renderToString} from 'react-dom/server'

import {cleanup, render, screen} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {ThemeProvider, useTheme} from '@/components/theme-provider'
import {STUDIO_THEME_STORAGE_KEY} from '@/lib/studio/theme-init-script'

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

    afterEach(() => {
        cleanup()
    })

    it('applies a stored theme after mount and persists toggles', async () => {
        window.localStorage.setItem(STUDIO_THEME_STORAGE_KEY, 'dark')

        render(
            <ThemeProvider>
                <ThemeProbe />
            </ThemeProvider>,
        )

        expect(await screen.findByTestId('theme')).toHaveTextContent('dark')
        expect(screen.getByTestId('resolved')).toHaveTextContent('dark')
        expect(document.documentElement.classList.contains('dark')).toBe(true)

        screen.getByRole('button', {name: 'light'}).click()
        expect(await screen.findByTestId('theme')).toHaveTextContent('light')
        expect(document.documentElement.classList.contains('light')).toBe(true)
        expect(window.localStorage.getItem(STUDIO_THEME_STORAGE_KEY)).toBe('light')
    })

    it('hydrates on a dark-preference OS without a mismatch', async () => {
        const container = document.createElement('div')
        container.innerHTML = renderToString(
            <ThemeProvider>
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
                    <ThemeProvider>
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
